import { childrenOf, find, FS_TEXT, isError, join, readFile } from '@/core/shell/fs'
import type { Result } from '@/core/shell/types'
import { applyText, hasItem, isStored, namesIn, remove, store } from '../apply'
import { decode, KubeError } from '../decode'
import { kindOf, type KindId, type KindInfo } from '../kinds'
import { draftPath } from '../laptop'
import { change } from '../tick'
import type { Cluster } from '../types'
import { YamlError, toYaml, type Yaml } from '../yaml'
import { absent, deploymentIn, picker, refuse, reply, targetsOf, waitFor, type Call, type Said } from './call'
import { objectOf } from './encode'
import { sheetOf } from './sheets'

/** Всё, что меняет просьбу: apply, create, delete, scale, expose, autoscale, run, edit. */

/** Файлы после -f: файл, папка или «-» для ввода из трубы. */
function sources({ ctx, m, opts }: Call): { file: string; text: string }[] | string {
  const list: { file: string; text: string }[] = []
  for (const path of opts.all('-f', '--filename').flatMap((item) => item.split(','))) {
    if (path === '-') {
      list.push({ file: 'STDIN', text: ctx.stdin ?? '' })
      continue
    }
    if (/^https?:/.test(path)) return 'тренажёр: манифесты из интернета здесь не скачать, только файлы с ноутбука\n'
    const found = find(m, path, ctx.user)
    if (isError(found)) return found === 'ENOENT' ? `error: the path "${path}" does not exist\n` : `error: open ${path}: ${FS_TEXT[found].toLowerCase()}\n`
    const inside = found.node.kind === 'dir' ? childrenOf(m.disk, found.path).filter((name) => /\.(ya?ml|json)$/.test(name)).map((name) => ({ file: `${path.replace(/\/$/, '')}/${name}`, at: join(found.path, name) })) : [{ file: path, at: found.path }]
    if (inside.length === 0) return `error: error reading [${path}]: recognized file extensions are [.json .yaml .yml]\n`
    for (const { file, at } of inside) {
      const node = readFile(m, at, ctx.user)
      if (isError(node)) return `error: open ${file}: ${FS_TEXT[node].toLowerCase()}\n`
      list.push({ file, text: node.text })
    }
  }
  return list
}

function applyFiles(call: Call, verb: 'apply' | 'create'): Result {
  const files = sources(call)
  if (typeof files === 'string') return refuse(call, files)
  if (files.length === 0) return refuse(call, 'error: must specify one of -f and -k\n')
  let failed = false
  const said: Said[] = []
  const c = change(call.c, (draft) => {
    for (const { file, text } of files) {
      const report = applyText(draft, text, file, verb)
      said.push(...report.said)
      failed ||= report.failed
    }
  })
  const dry = call.opts.get('--dry-run')
  if (dry === undefined || dry === 'none') return reply(call, { c, said, code: failed ? 1 : 0 })
  const mark = ` (${dry === 'server' ? 'server ' : ''}dry run)\n`
  return reply(call, { said: said.map(([stream, text]): Said => [stream, stream === 'out' ? text.replace(/\n$/, mark) : text]), code: failed ? 1 : 0 })
}
export const apply = (call: Call) => applyFiles(call, 'apply')

/** Создать объект, собранный из ключей команды. С --dry-run=client -o yaml он только печатается: так делают заготовку манифеста. */
function make(call: Call, raw: { [key: string]: Yaml }, taken: (many: string, name: string) => string, word = 'created'): Result {
  const { opts, c } = call
  const dry = opts.get('--dry-run')
  try {
    const { info, item } = decode(raw, 'STDIN', () => false)
    const { name } = item.value
    if (dry === 'client' && opts.get('-o', '--output') === 'yaml') return reply(call, { out: toYaml(raw) })
    if (hasItem(c, info, name)) return refuse(call, taken(info.many, name))
    if (dry !== undefined && dry !== 'none') return reply(call, { out: `${info.one}/${name} ${word} (${dry === 'server' ? 'server ' : ''}dry run)\n` })
    return reply(call, { c: change(c, (draft) => void store(draft, item)), out: `${info.one}/${name} ${word}\n` })
  } catch (error) {
    if (error instanceof KubeError) return refuse(call, `${error.message}\n`)
    throw error
  }
}
const exists = (many: string, name: string) => `Error from server (AlreadyExists): ${many} "${name}" already exists\n`

/** --from-literal=КЛЮЧ=значение, --from-file=файл, --from-env-file=файл. */
function dataFrom({ ctx, m, opts }: Call): Record<string, string> | string {
  const data: Record<string, string> = {}
  for (const pair of opts.all('--from-literal')) {
    const cut = pair.indexOf('=')
    if (cut < 1) return `error: invalid literal source ${pair}, expected key=value\n`
    data[pair.slice(0, cut)] = pair.slice(cut + 1).replace(/^(["'])(.*)\1$/, '$2')
  }
  for (const [flag, item] of [...opts.all('--from-file').map((path) => ['file', path] as const), ...opts.all('--from-env-file').map((path) => ['env', path] as const)]) {
    const [key, path] = flag === 'file' && item.includes('=') ? [item.slice(0, item.indexOf('=')), item.slice(item.indexOf('=') + 1)] : [item.split('/').at(-1)!, item]
    const node = readFile(m, path, ctx.user)
    if (isError(node)) return `error: error reading ${path}: ${FS_TEXT[node].toLowerCase()}\n`
    if (flag === 'file') data[key] = node.text
    else for (const line of node.text.split('\n')) if (/^\s*[^#\s][^=]*=/.test(line)) data[line.slice(0, line.indexOf('=')).trim()] = line.slice(line.indexOf('=') + 1)
  }
  return data
}

export function create(call: Call): Result {
  const { opts, words, tail } = call
  const [what, ...rest] = words
  if (!what) return opts.has('-f', '--filename') ? applyFiles(call, 'create') : refuse(call, 'error: must specify one of -f and -k\n')
  const name = what === 'secret' ? rest[1] : rest[0]
  const metadata = { name: name ?? '' }
  if (what === 'secret' && rest[0] !== 'generic') return refuse(call, 'тренажёр: секреты здесь создают так: kubectl create secret generic имя --from-literal=КЛЮЧ=значение\n')
  if (!/^(deployment|deploy|configmap|cm|secret)$/.test(what)) return refuse(call, `тренажёр: kubectl create здесь умеет deployment, configmap, secret и -f файл\n`)
  if (!name) return refuse(call, `error: exactly one NAME is required, got 0\nSee 'kubectl create ${what} -h' for help and examples\n`)
  if (/^dep/.test(what)) {
    const image = opts.get('--image')
    if (!image) return refuse(call, 'error: required flag(s) "image" not set\n')
    const labels = { app: name }
    const port = Number(opts.get('--port'))
    const container = { image, name: image.split('/').at(-1)!.split(/[:@]/)[0]!, resources: {}, ...(port && { ports: [{ containerPort: port }] }), ...(tail && { command: tail }) }
    return make(call, { apiVersion: 'apps/v1', kind: 'Deployment', metadata: { ...metadata, labels }, spec: { replicas: Number(opts.get('--replicas') ?? 1), selector: { matchLabels: labels }, strategy: {}, template: { metadata: { labels }, spec: { containers: [container] } } }, status: {} }, (many, own) => `error: failed to create deployment: ${many} "${own}" already exists\n`)
  }
  const data = dataFrom(call)
  if (typeof data === 'string') return refuse(call, data)
  return what === 'secret'
    ? make(call, { apiVersion: 'v1', stringData: data, kind: 'Secret', metadata }, (many, own) => `error: failed to create secret ${many} "${own}" already exists\n`)
    : make(call, { apiVersion: 'v1', data, kind: 'ConfigMap', metadata }, (many, own) => `error: failed to create configmap: ${many} "${own}" already exists\n`)
}

export function expose(call: Call): Result {
  const { c, opts } = call
  const found = deploymentIn(call, 'expose')
  if ('error' in found) return refuse(call, found.error)
  const dep = c.deployments.find((item) => item.name === found.name)!
  const port = Number(opts.get('--port') ?? dep.template.container.port ?? NaN)
  if (!port) return refuse(call, "error: couldn't find port via --port flag or introspection\nSee 'kubectl expose -h' for help and examples\n")
  const target = opts.get('--target-port')
  const targetPort = target === undefined ? port : /^\d+$/.test(target) ? Number(target) : target
  const type = opts.get('--type')
  return make(call, { apiVersion: 'v1', kind: 'Service', metadata: { name: opts.get('--name') ?? dep.name, ...(dep.labels && { labels: dep.labels }) }, spec: { ports: [{ port, protocol: 'TCP', targetPort }], selector: dep.selector, ...(type && { type }) }, status: { loadBalancer: {} } }, exists, 'exposed')
}

export function autoscale(call: Call): Result {
  const { opts } = call
  const found = deploymentIn(call, 'autoscale')
  if ('error' in found) return refuse(call, found.error)
  const max = Number(opts.get('--max'))
  if (!max) return refuse(call, 'error: required flag(s) "max" not set\n')
  const cpu = Number((opts.get('--cpu', '--cpu-percent') ?? '80').replace('%', ''))
  return make(call, { apiVersion: 'autoscaling/v2', kind: 'HorizontalPodAutoscaler', metadata: { name: opts.get('--name') ?? found.name }, spec: { maxReplicas: max, metrics: [{ resource: { name: 'cpu', target: { averageUtilization: cpu, type: 'Utilization' } }, type: 'Resource' }], minReplicas: Number(opts.get('--min') ?? 1), scaleTargetRef: { apiVersion: 'apps/v1', kind: 'Deployment', name: found.name } } }, exists, 'autoscaled')
}

export function run(call: Call): Result {
  const { opts, words, tail } = call
  const [name] = words
  const image = opts.get('--image')
  if (!name) return refuse(call, "error: NAME is required for run\nSee 'kubectl run -h' for help and examples\n")
  if (!image) return refuse(call, 'error: required flag(s) "image" not set\n')
  if (opts.has('-i', '-t', '--rm')) return refuse(call, 'тренажёр: пода с живым терминалом здесь нет. Спросить соседа можно из готового: kubectl exec имя-пода -- curl -s http://api/api/version\n')
  const port = Number(opts.get('--port'))
  return make(call, { apiVersion: 'v1', kind: 'Pod', metadata: { labels: { run: name }, name }, spec: { containers: [{ image, name, resources: {}, ...(port && { ports: [{ containerPort: port }] }), ...(tail && { args: tail }) }], dnsPolicy: 'ClusterFirst', restartPolicy: 'Always' }, status: {} }, exists)
}

export function scale(call: Call): Result {
  const { c, opts } = call
  const found = deploymentIn(call, 'scale')
  if ('error' in found) return refuse(call, found.error)
  const replicas = Number(opts.get('--replicas') ?? NaN)
  if (!Number.isInteger(replicas) || replicas < 0) return refuse(call, 'error: The --replicas=COUNT flag is required, and COUNT must be greater than or equal to 0\n')
  return reply(call, { c: change(c, (draft) => void (draft.deployments.find((dep) => dep.name === found.name)!.replicas = replicas)), out: `deployment.apps/${found.name} scaled\n` })
}

/** Столько ждём, пока под закончит дела: больше он и сам не получит. */
const GRACE = 35_000

export function del(call: Call): Result {
  const { c, opts, words } = call
  const chosen: { info: KindInfo; name: string }[] = []
  let err = ''
  let warning = ''
  if (opts.has('-f', '--filename')) {
    const files = sources(call)
    if (typeof files === 'string') return refuse(call, files)
    try {
      for (const { file, text } of files) chosen.push(...namesIn(text, file))
    } catch (error) {
      if (error instanceof KubeError || error instanceof YamlError) return refuse(call, `${error instanceof YamlError ? 'error: ' : ''}${error.message}\n`)
      throw error
    }
  } else {
    if (words.length === 0) return refuse(call, 'error: You must provide one or more resources by argument or filename.\nExample resource specifications include:\n   \'-f rsrc.yaml\'\n   \'--filename=rsrc.json\'\n   \'<resource> <name>\'\n   \'<resource>\'\n')
    if (words[0] === 'all') return refuse(call, 'тренажёр: удаляй по видам, например kubectl delete deployment --all\n')
    const targets = targetsOf(words)
    if (typeof targets === 'string') return refuse(call, targets)
    const label = opts.get('-l', '--selector')
    const phase = opts.get('--field-selector')
    if (phase !== undefined && !/^status\.phase=\w+$/.test(phase)) return refuse(call, 'тренажёр: --field-selector при удалении здесь знает только status.phase\n')
    for (const { info, name } of targets) {
      if (name !== null) chosen.push({ info, name })
      else if (label === undefined && phase === undefined && !opts.has('--all')) return refuse(call, 'error: resource(s) were provided, but no name was specified\n')
      else if (isStored(info.id)) chosen.push(...sheetOf(c, info.id).rows.filter((row) => row.name !== 'kubernetes' && row.name !== 'kube-root-ca.crt' && picker(label)(row.labels) && (phase === undefined || c.pods.find((pod) => pod.name === row.name)?.phase === phase.split('=')[1])).map((row) => ({ info, name: row.name })))
    }
    if (chosen.length === 0) return reply(call, { err: 'No resources found\n' })
  }
  const foreign = chosen.find(({ info }) => !isStored(info.id) || info.id === 'nodes')
  if (foreign) return refuse(call, `тренажёр: ${foreign.info.one} здесь не удаляют\n`)

  const force = opts.has('--force')
  const gone: { info: KindInfo; name: string }[] = []
  let next = change(c, (draft) => {
    for (const { info, name } of chosen) {
      if (!isStored(info.id) || !remove(draft, info.id, name)) err += absent(info, name)
      else gone.push({ info, name })
    }
    if (force) draft.pods = draft.pods.filter((pod) => !gone.some(({ info, name }) => info.id === 'pods' && name === pod.name))
  })
  const out = gone.map(({ info, name }) => `${info.one} "${name}" ${force ? 'force deleted' : 'deleted'} from default namespace\n`).join('')
  if (force && gone.length > 0) warning = 'Warning: Immediate deletion does not wait for confirmation that the running resource has been terminated. The resource may continue to run on the cluster indefinitely.\n'
  // Удаляя под, kubectl возвращается, только когда того не стало.
  const waiting = (now: Cluster) => now.pods.some((pod) => gone.some(({ info, name }) => info.id === 'pods' && name === pod.name))
  if (opts.get('--wait') !== 'false') next = waitFor(next, (now) => !waiting(now), GRACE)
  const stuck = waiting(next) && opts.get('--wait') !== 'false' ? '^C\nтренажёр: сервер этого пода молчит, подтвердить удаление некому, и kubectl ждал бы дальше. Убрать запись можно так: kubectl delete pod имя --force --grace-period=0\n' : ''
  return reply(call, { c: next, said: [['err', warning], ['out', out + stuck], ['err', err]], code: gone.length < chosen.length ? 1 : 0 })
}

const HEADER = "# Please edit the object below. Lines beginning with a '#' will be ignored,\n# and an empty file will abort the edit. If an error occurs while saving this file will be\n# reopened with the relevant failures.\n#\n"

export function edit(call: Call): Result {
  const { c, m, words } = call
  const targets = targetsOf(words)
  if (typeof targets === 'string') return refuse(call, targets)
  const [target] = targets
  if (!target?.name) return refuse(call, 'тренажёр: здесь правят по одному объекту: kubectl edit deployment api\n')
  const { info, name } = target
  const editable: KindId[] = ['deployments', 'services', 'ingresses', 'configmaps', 'secrets', 'hpas']
  if (!editable.includes(info.id)) return refuse(call, `тренажёр: kubectl edit здесь открывает ${editable.map((id) => kindOf(id).names[1]).join(', ')}\n`)
  if (!isStored(info.id) || !hasItem(c, info, name)) return refuse(call, absent(info, name))
  return { ...reply(call, {}), edit: { path: draftPath(m), text: HEADER + toYaml(objectOf(c, info.id, name)), fresh: false } }
}
