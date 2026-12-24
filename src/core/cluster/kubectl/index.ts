import { isResult, parseArgs } from '@/core/shell/args'
import type { Ctx, Machine, Result } from '@/core/shell/types'
import type { Manual } from '@/shared/bench/types'
import { brainUp } from '../draft'
import { KINDS } from '../kinds'
import { catchUp } from '../laptop'
import type { Call, Handler } from './call'
import { apply, autoscale, create, del, edit, expose, run, scale } from './change'
import { describe } from './describe'
import { listEvents } from './events'
import { get } from './get'
import { exec, logs, portForward } from './inside'
import { kubectlManual } from './manual'
import { clusterInfo, config, explain, version } from './misc'
import { cordon, drain, top } from './nodes'
import { rollout, set } from './rollout'

export { kubectlManual }

const VERBS: Record<string, Handler> = { get, describe, events: listEvents, logs, apply, create, run, delete: del, expose, scale, autoscale, set, rollout, exec, 'port-forward': portForward, top, cordon: cordon(true), uncordon: cordon(false), drain, edit, explain, config, 'cluster-info': clusterInfo, version }
/** Настоящие подкоманды, которых здесь нет: говорим честно. */
const REAL = ['annotate', 'api-resources', 'api-versions', 'attach', 'auth', 'certificate', 'completion', 'cp', 'debug', 'diff', 'kustomize', 'label', 'options', 'patch', 'plugin', 'proxy', 'replace', 'taint', 'wait']
/** Говорят только с файлом настроек на ноутбуке. */
const LOCAL = ['config']

/** Сколько правок отделяет одно слово от другого: для «может, ты хотел это». */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => [...next, j === 0 ? i : Math.min(up + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))], [])
  return row[b.length]!
}

function unknown(verb: string): Result {
  if (REAL.includes(verb)) return { err: `тренажёр: kubectl ${verb} здесь нет. Что есть, покажет man kubectl\n`, code: 1 }
  const near = [...Object.keys(VERBS), ...REAL].filter((name) => distance(verb, name) <= 2 || (verb.length > 2 && name.startsWith(verb))).sort()
  return { err: `error: unknown command "${verb}" for "kubectl"\n${near.length > 0 ? `\nDid you mean this?\n${near.map((name) => `\t${name}\n`).join('')}` : ''}`, code: 1 }
}

/** Справка подкоманды вместе с вложенной: у rollout status свои ключи. */
function manualFor(verb: string, words: string[]): Pick<Manual, 'flags' | 'takes'> {
  const chain = [kubectlManual]
  for (const word of [verb, ...words]) {
    const next = chain.at(-1)!.sub?.[word]
    if (!next) break
    chain.push(next)
  }
  return { flags: Object.assign({}, ...chain.map((item) => item.flags)), takes: chain.flatMap((item) => item.takes ?? []) }
}

export function kubectl(ctx: Ctx): Result {
  // -o=wide и -owide - одно и то же.
  const args = ctx.args.map((word) => (/^-[a-z]=/.test(word) ? word.replace('=', '') : word))
  const lead = args.findIndex((word, index) => !word.startsWith('-') && !/^(-n|--namespace)$/.test(args[index - 1] ?? ''))
  if (lead < 0) return { err: args.length > 0 && !/^(-h|--help)$/.test(args[0]!) ? `error: unknown flag: ${args[0]}\n` : '', out: 'kubectl controls the Kubernetes cluster manager.\n\nтренажёр: что умеет, покажет man kubectl, а подробно об одной подкоманде — man kubectl get\n' }
  const verb = args[lead]!
  const handler = VERBS[verb]
  if (!handler) return verb === 'help' ? { out: 'тренажёр: справка здесь по-русски: man kubectl или man kubectl get\n' } : unknown(verb)
  const all = [...args.slice(0, lead), ...args.slice(lead + 1)]
  const cut = all.indexOf('--')
  const own = cut < 0 ? all : all.slice(0, cut)
  if (own.some((word) => word === '-h' || word === '--help')) return { out: `тренажёр: справка здесь по-русски: man kubectl ${verb}\n` }
  const opts = parseArgs({ name: `kubectl ${verb}`, args: own }, manualFor(verb, own.filter((word) => !word.startsWith('-'))))
  if (isResult(opts)) return opts
  const space = opts.get('-n', '--namespace')
  if ((space !== undefined && space !== 'default') || opts.has('-A', '--all-namespaces')) return { err: 'тренажёр: здесь видно только пространство имён default, без -n и -A\n', code: 1 }

  const m = catchUp(ctx.m)
  if (!m.kube) return { err: 'The connection to the server localhost:8080 was refused - did you specify the right host or port?\n', code: 1 }
  if (!brainUp(m.kube) && !LOCAL.includes(verb)) return { m, err: `Unable to connect to the server: dial tcp ${m.kube.nodes.find((node) => node.control)?.ip}:6443: i/o timeout\n`, code: 1 }
  const call: Call = { ctx, m, c: m.kube, opts, words: opts.rest, tail: cut < 0 ? null : all.slice(cut + 1) }
  return handler(call)
}

/** Продолжения по Tab: виды объектов и их имена. */
export function completeKubectl(m: Machine, typed: string[]): string[] {
  const c = m.kube
  if (!c) return []
  const last = typed.at(-1) ?? ''
  if (/^(-f|--filename)$/.test(last)) return []
  if (/^(-o|--output)$/.test(last)) return ['wide', 'yaml', 'json', 'name']
  if (/^(-l|--selector)$/.test(last)) return [...new Set(c.pods.flatMap((pod) => Object.entries(pod.labels).filter(([key]) => key !== 'pod-template-hash').map((pair) => pair.join('='))))]
  const words = typed.filter((word) => !word.startsWith('-'))
  const [verb = '', second = ''] = words
  const deployments = c.deployments.map((dep) => `deployment/${dep.name}`)
  const pods = c.pods.map((pod) => pod.name)
  const names = (kind: string): string[] => {
    const info = KINDS.find((item) => item.names.includes(kind))
    const lists: Partial<Record<string, { name: string }[]>> = { pods: c.pods, deployments: c.deployments, replicasets: c.replicaSets, services: c.services, ingresses: c.ingresses, configmaps: c.configMaps, secrets: c.secrets, hpas: c.hpas, nodes: c.nodes }
    return (lists[info?.id ?? ''] ?? []).map((item) => item.name)
  }
  const sub = kubectlManual.sub?.[verb]
  if (words.length === 1 && sub?.sub && !['scale', 'expose', 'autoscale'].includes(verb)) return Object.keys(sub.sub)
  if (['get', 'describe', 'delete', 'edit', 'top'].includes(verb)) return names(second)
  if (verb === 'logs' || verb === 'exec') return words.length === 1 ? [...pods, ...deployments] : []
  if (verb === 'port-forward') return words.length === 1 ? [...pods.map((name) => `pod/${name}`), ...c.services.map((item) => `service/${item.name}`)] : []
  if (['cordon', 'uncordon', 'drain'].includes(verb)) return names('nodes')
  if (['scale', 'expose', 'autoscale'].includes(verb)) return words.length === 1 ? ['deployment', ...deployments] : words.length === 2 && second === 'deployment' ? names('deployments') : []
  if ((verb === 'rollout' || verb === 'set') && words.length === 2) return deployments
  if (verb === 'set' && second === 'image' && words.length === 3) return c.deployments.filter((dep) => words[2] === `deployment/${dep.name}`).map((dep) => `${dep.template.container.name}=${dep.template.container.image}`)
  if (verb === 'explain') return KINDS.map((item) => item.names[1] ?? item.names[0]!)
  return []
}
