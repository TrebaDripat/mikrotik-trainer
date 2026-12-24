import type { Result } from '@/core/shell/types'
import { RESTARTED } from '../apply'
import { rolloutOf } from '../controllers'
import { same } from '../names'
import { change, tick } from '../tick'
import type { ContainerSpec, Deployment } from '../types'
import { cpuOf, memOf } from '../units'
import { absent, deploymentIn, refuse, reply, waited, type Call } from './call'
import { templateText } from './describe'

/** Выкатка: set меняет шаблон пода, rollout следит за тем, что из этого вышло, и возвращает назад. */

const HOUR = 3_600_000
/** Дольше ждать нечего: само уже не рассосётся. */
const ENOUGH = 900_000

const edit = (call: Call, name: string, how: (dep: Deployment) => void) => change(call.c, (c) => how(c.deployments.find((dep) => dep.name === name)!))
/** 30s, 5m, 1h -> мс. */
const duration = (text: string | undefined) => {
  const [, count, unit] = /^(\d+)(s|m|h)?$/.exec(text ?? '') ?? []
  return count === undefined || Number(count) === 0 ? null : Number(count) * (unit === 'h' ? HOUR : unit === 'm' ? 60_000 : 1000)
}

function status(call: Call, name: string): Result {
  const limit = duration(call.opts.get('--timeout'))
  const from = call.c.now
  let { c } = call
  let out = ''
  for (let last = ''; ; c = tick(c, 1000)) {
    const dep = c.deployments.find((item) => item.name === name)!
    const { updated, total, ready, stuck } = rolloutOf(c, dep)
    const passed = c.now - from
    if (stuck) return reply(call, { c, out, err: `error: deployment "${name}" exceeded its progress deadline\n${waited(passed)}`, code: 1 })
    const wait = `Waiting for deployment "${name}" rollout to finish: `
    const line =
      updated < dep.replicas ? `${wait}${updated} out of ${dep.replicas} new replicas have been updated...\n`
      : total > updated ? `${wait}${total - updated} old replicas are pending termination...\n`
      : ready < updated ? `${wait}${ready} of ${updated} updated replicas are available...\n`
      : ''
    if (!line) return reply(call, { c, out: `${out}deployment "${name}" successfully rolled out\n${waited(passed)}` })
    if (line !== last) out += line
    last = line
    if (limit !== null && passed >= limit) return reply(call, { c, out, err: `error: timed out waiting for the condition\n${waited(passed)}`, code: 1 })
    if (passed >= ENOUGH) return reply(call, { c, out: `${out}^C\nтренажёр: прошло ${ENOUGH / 60_000} минут, и ничего не сдвинулось. Настоящий kubectl ждал бы дальше. Посмотри, что с подами: kubectl get pods\n`, code: 1 })
  }
}

function history(call: Call, dep: Deployment): Result {
  const all = [...dep.history, { revision: dep.revision, template: dep.template }].sort((a, b) => a.revision - b.revision)
  const wanted = call.opts.get('--revision')
  if (wanted === undefined) return reply(call, { out: `deployment.apps/${dep.name} \nREVISION  CHANGE-CAUSE\n${all.map(({ revision }) => `${String(revision).padEnd(10)}<none>\n`).join('')}\n` })
  const found = all.find(({ revision }) => revision === Number(wanted))
  if (!found) return refuse(call, `error: unable to find the specified revision\n`)
  const hash = call.c.replicaSets.find((set) => set.deployment === dep.name && set.revision === found.revision)?.hash
  return reply(call, { out: `deployment.apps/${dep.name} with revision #${found.revision}\n${templateText(found.template, hash)}\n` })
}

function undo(call: Call, dep: Deployment): Result {
  const wanted = call.opts.get('--to-revision')
  if (wanted === undefined && dep.history.length === 0) return refuse(call, `error: no rollout history found for deployment "${dep.name}"\n`)
  const byAge = [...dep.history].sort((a, b) => b.revision - a.revision)
  const target = wanted === undefined || wanted === '0' ? byAge[0] : Number(wanted) === dep.revision ? { revision: dep.revision, template: dep.template } : byAge.find(({ revision }) => revision === Number(wanted))
  if (!target) return refuse(call, `error: unable to find specified revision ${wanted} in history\n`)
  if (same(target.template, dep.template)) return reply(call, { out: `deployment.apps/${dep.name} skipped rollback (current template already matches revision ${target.revision})\n` })
  return reply(call, { c: edit(call, dep.name, (draft) => void (draft.template = structuredClone(target.template))), out: `deployment.apps/${dep.name} rolled back\n` })
}

export function rollout(call: Call): Result {
  const [verb = '', ...words] = call.words
  const inner = { ...call, words }
  if (['', 'pause', 'resume'].includes(verb)) return refuse(call, `тренажёр: ${verb ? `rollout ${verb} здесь нет. Есть` : 'после rollout пишут'} status, history, undo или restart\n`)
  if (!['status', 'history', 'undo', 'restart'].includes(verb)) return refuse(call, `error: unknown command "${verb}" for "kubectl rollout"\nSee 'kubectl rollout -h' for help and examples\n`)
  const found = deploymentIn(inner, 'rollout')
  if ('error' in found) return refuse(call, found.error)
  const dep = call.c.deployments.find((item) => item.name === found.name)!
  if (verb === 'status') return status(inner, dep.name)
  if (verb === 'history') return history(inner, dep)
  if (verb === 'undo') return undo(inner, dep)
  const at = new Date(call.c.now).toISOString().replace('.000Z', 'Z')
  return reply(call, { c: edit(call, dep.name, (draft) => void (draft.template.annotations = { ...draft.template.annotations, [RESTARTED]: at })), out: `deployment.apps/${dep.name} restarted\n` })
}

/** КЛЮЧ=значение ставит переменную, КЛЮЧ- убирает. */
function withEnv(container: ContainerSpec, changes: string[]): string | null {
  for (const change of changes) {
    const cut = change.indexOf('=')
    if (cut < 0 && !change.endsWith('-')) return `error: environment variables must be of the form KEY=VALUE\n`
    const name = cut < 0 ? change.slice(0, -1) : change.slice(0, cut)
    const old = container.env.findIndex((item) => item.name === name)
    if (cut < 0) container.env = container.env.filter((item) => item.name !== name)
    else if (old >= 0) container.env[old] = { name, value: change.slice(cut + 1) }
    else container.env.push({ name, value: change.slice(cut + 1) })
  }
  return null
}

/** cpu=100m,memory=128Mi */
function withAmounts(target: ContainerSpec['limits'], text: string | undefined) {
  for (const part of (text ?? '').split(',').filter(Boolean)) {
    const [key, value] = part.split('=')
    if (key === 'cpu') target.cpu = cpuOf(value)
    if (key === 'memory') target.mem = memOf(value)
  }
}

export function set(call: Call): Result {
  const { c, opts } = call
  const [what = '', ...words] = call.words
  if (!['image', 'env', 'resources'].includes(what)) return refuse(call, `тренажёр: kubectl set здесь умеет image, env и resources\n`)
  const found = deploymentIn({ c, words }, 'set')
  if ('error' in found) return refuse(call, found.error)
  const { name, rest } = found
  const { container } = c.deployments.find((dep) => dep.name === name)!.template
  const next = structuredClone(container)
  let done = ''
  if (what === 'image') {
    if (rest.length === 0) return refuse(call, 'error: at least one image update is required\n')
    for (const pair of rest) {
      const [target = '', image = ''] = [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]
      if (target !== container.name && target !== '*') return refuse(call, `error: unable to find container named "${target}"\n`)
      next.image = image
    }
    done = 'image updated'
  } else if (what === 'env') {
    if (opts.has('--list')) return reply(call, { out: `# deployments/${name}, container ${container.name}\n${[...container.envFrom.map(({ kind, name: own }) => `# ${own} from ${kind.toLowerCase()}\n`), ...container.env.map(({ name: key, value, from }) => (from ? `# ${key} from ${from.kind.toLowerCase()} ${from.name}, key ${from.key}\n` : `${key}=${value}\n`))].join('')}` })
    const from = /^(configmap|cm|secret)\/(.+)$/.exec(opts.get('--from') ?? '')
    if (from) {
      const secret = from[1] === 'secret'
      const source = (secret ? c.secrets : c.configMaps).find((item) => item.name === from[2])
      if (!source) return refuse(call, absent({ many: secret ? 'secrets' : 'configmaps' }, from[2]!))
      next.env = [...next.env.filter((item) => !(item.name in source.data)), ...Object.keys(source.data).map((key) => ({ name: key, from: { kind: secret ? ('Secret' as const) : ('ConfigMap' as const), name: source.name, key } }))]
    } else if (rest.length === 0) return refuse(call, 'error: at least one environment variable must be provided\n')
    const wrong = withEnv(next, rest)
    if (wrong) return refuse(call, wrong)
    done = 'env updated'
  } else {
    try {
      withAmounts(next.limits, opts.get('--limits'))
      withAmounts(next.requests, opts.get('--requests'))
    } catch (error) {
      return refuse(call, `error: ${error instanceof Error ? error.message : ''}\n`)
    }
    if (next.limits.mem !== null && next.requests.mem !== null && next.requests.mem > next.limits.mem) return refuse(call, `The Deployment "${name}" is invalid: spec.template.spec.containers[0].resources.requests: Invalid value: must be less than or equal to memory limit\n`)
    done = 'resource requirements updated'
  }
  // То же самое, что было: выкатки не будет, и kubectl молчит.
  if (same(next, container)) return reply(call, {})
  return reply(call, { c: edit(call, name, (dep) => void (dep.template.container = next)), out: `deployment.apps/${name} ${done}\n` })
}
