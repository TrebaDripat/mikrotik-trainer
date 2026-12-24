import type { Result } from '@/core/shell/types'
import { hasItem, isStored } from '../apply'
import { kindOf, type KindInfo } from '../kinds'
import { tick } from '../tick'
import type { Cluster } from '../types'
import { toYaml, type Yaml } from '../yaml'
import { absent, grid, picker, refuse, reply, targetsOf, type Call } from './call'
import { jsonPath, objectOf, sliceOf } from './encode'
import { getEvents } from './events'
import { cellsOf, sheetOf, type Row, type Sheet } from './sheets'

/** kubectl get: таблица, имена, YAML или одно поле. */

const NOTHING = 'No resources found in default namespace.\n'
/** Столько секунд показываем с -w, прежде чем вернуть терминал. */
const WATCH = 20

/** Отбор подов по полям: status.phase=Running, spec.nodeName=shop-2. */
function fieldPicker(c: Cluster, info: KindInfo, text: string | undefined): ((name: string) => boolean) | null {
  const rules = (text ?? '').split(',').filter(Boolean).map((rule) => /^(.+?)(!=|==|=)(.*)$/.exec(rule) ?? [])
  if (rules.some(([, key = '']) => key !== 'metadata.name' && (info.id !== 'pods' || !/^(status\.phase|spec\.nodeName)$/.test(key)))) return null
  return (name) => {
    const pod = c.pods.find((item) => item.name === name)
    const own: Record<string, string> = { 'metadata.name': name, 'status.phase': pod?.phase ?? '', 'spec.nodeName': pod?.node ?? '' }
    return rules.every(([, key = '', sign, value]) => (own[key] === value) !== (sign === '!='))
  }
}

/** Порядок строк по --sort-by. */
function sorter(c: Cluster, by: string): ((a: Row, b: Row) => number) | null {
  const path = by.replace(/^\{|\}$/g, '').replace(/^\./, '')
  if (path === 'metadata.name') return (a, b) => (a.name < b.name ? -1 : 1)
  if (path === 'metadata.creationTimestamp' || path === 'status.startTime') return (a, b) => a.created - b.created
  const restarts = (row: Row) => c.pods.find((pod) => pod.name === row.name)?.restarts ?? 0
  return path === 'status.containerStatuses[0].restartCount' ? (a, b) => restarts(a) - restarts(b) : null
}

export function get(call: Call): Result {
  const { c, opts, words } = call
  if (words.length === 0) return refuse(call, `You must specify the type of resource to get. Use "kubectl api-resources" for a complete list of supported resources.\n\nerror: Required resource not specified.\nUse "kubectl explain <resource>" for a detailed description of that resource (e.g. kubectl explain pods).\nSee 'kubectl get -h' for help and examples\n`)
  const everything = words[0] === 'all'
  const targets = everything ? (['pods', 'services', 'deployments', 'replicasets', 'hpas'] as const).map((id) => ({ info: kindOf(id), name: null })) : targetsOf(words)
  if (typeof targets === 'string') return refuse(call, targets)
  if (targets.some(({ info }) => info.id === 'events')) return targets.length === 1 ? getEvents(call) : refuse(call, 'тренажёр: события спрашивай отдельно: kubectl get events\n')

  const sort = opts.get('--sort-by')
  const order = sort === undefined ? null : sorter(c, sort)
  if (sort !== undefined && !order) return refuse(call, 'тренажёр: здесь сортируют по .metadata.name, .metadata.creationTimestamp и .status.containerStatuses[0].restartCount\n')
  const kinds = [...new Set(targets.map(({ info }) => info))]
  const chosen = picker(opts.get('-l', '--selector'))
  const warning = kinds.some(({ id }) => id === 'endpoints') ? 'Warning: v1 Endpoints is deprecated in v1.33+; use discovery.k8s.io/v1 EndpointSlice\n' : ''
  let err = ''
  let code = 0
  const groups: { info: KindInfo; pick: (now: Cluster) => Sheet }[] = []
  for (const info of kinds) {
    const names = targets.flatMap((target) => (target.info === info && target.name !== null ? [target.name] : []))
    const id = info.id as Exclude<KindInfo['id'], 'events'>
    if (!fieldPicker(c, info, opts.get('--field-selector'))) return refuse(call, 'тренажёр: --field-selector здесь знает metadata.name, а у подов ещё status.phase и spec.nodeName\n')
    const pick = (now: Cluster) => {
      const sheet = sheetOf(now, id)
      const fits = fieldPicker(now, info, opts.get('--field-selector'))!
      const rows = sheet.rows.filter((row) => (names.length === 0 || names.includes(row.name)) && chosen(row.labels) && fits(row.name))
      return { ...sheet, rows: order ? rows.sort(order) : rows }
    }
    const { rows } = pick(c)
    for (const name of names) {
      if (rows.some((row) => row.name === name)) continue
      err += absent(info, name)
      code = 1
    }
    if (rows.length > 0 || kinds.length === 1) groups.push({ info, pick })
  }

  const format = opts.get('-o', '--output')
  if (format && format !== 'wide') return written(call, format, groups.map(({ info, pick }) => ({ info, names: pick(c).rows.map((row) => row.name) })), targets.length === 1 && targets[0]!.name !== null, err, code)
  if (opts.has('-w', '--watch')) return groups.length === 1 ? watch(call, groups[0]!, err) : refuse(call, 'error: you may only specify a single resource type\n')
  if (groups.every(({ pick }) => pick(c).rows.length === 0)) return reply(call, { err: err || (kinds.some(({ id }) => id === 'nodes' || id === 'namespaces') ? 'No resources found\n' : NOTHING), code })
  const look = (info: KindInfo) => ({ wide: format === 'wide', labels: opts.has('--show-labels'), prefix: everything || kinds.length > 1 ? `${info.one}/` : '' })
  const parts = groups.map(({ info, pick }) => grid(cellsOf(c, info.id, pick(c), look(info)).slice(opts.has('--no-headers') ? 1 : 0)))
  return reply(call, { said: [['err', warning], ['out', parts.join('\n')], ['err', err]], code })
}

/** -o yaml, json, name, jsonpath. */
function written(call: Call, format: string, groups: { info: KindInfo; names: string[] }[], single: boolean, err: string, code: number): Result {
  const { c } = call
  const all = groups.flatMap(({ info, names }) => names.map((name) => ({ info, name })))
  if (format === 'name') return reply(call, { out: all.map(({ info, name }) => `${info.one}/${name}\n`).join(''), err, code })
  const [kind, pattern = ''] = [format.split('=')[0]!, format.slice(format.indexOf('=') + 1)]
  if (!['yaml', 'json', 'jsonpath'].includes(kind)) return refuse(call, `тренажёр: здесь работают -o wide, yaml, json, name и jsonpath\n`)
  if (code !== 0) return refuse(call, err)
  const items: Yaml[] = []
  for (const { info, name } of all) {
    if (isStored(info.id) && hasItem(c, info, name)) items.push(objectOf(c, info.id, name))
    else if (info.id === 'endpointslices' && name !== 'kubernetes') {
      const service = c.services.find((item) => name.startsWith(`${item.name}-`) && name.length === item.name.length + 6)
      const slice = service && sliceOf(c, service.name, name)
      if (slice) items.push(slice)
    } else if (single) return refuse(call, `тренажёр: ${info.one}/${name} создал сам кластер, целиком его здесь не показать\n`)
  }
  const root: Yaml = single ? (items[0] ?? null) : { apiVersion: 'v1', items, kind: 'List', metadata: { resourceVersion: '' } }
  if (kind === 'yaml') return reply(call, { out: toYaml(root), err })
  if (kind === 'json') return reply(call, { out: `${JSON.stringify(root, null, 4)}\n`, err })
  const found = jsonPath(root, pattern)
  return found === null ? refuse(call, 'тренажёр: jsonpath здесь простой: {.spec.replicas} или {.items[*].metadata.name}\n') : reply(call, { out: found && call.ctx.tty && !found.endsWith('\n') ? `${found}\n` : found, err })
}

/** -w: таблица, а за ней каждая перемена новой строкой. */
function watch(call: Call, { info, pick }: { info: KindInfo; pick: (now: Cluster) => Sheet }, err: string): Result {
  const { opts } = call
  const look = { wide: opts.get('-o', '--output') === 'wide', labels: opts.has('--show-labels') }
  let { c } = call
  const lines = cellsOf(c, info.id, pick(c), look)
  // Возраст меняется каждую секунду и сам по себе переменой не считается.
  const print = (row: Row) => [...row.cells, ...(row.wide ?? [])].join('|').replace(/ \(\w+ ago\)/g, '')
  const seen = new Map(pick(c).rows.map((row) => [row.name, print(row)]))
  for (let second = 0; second < WATCH; second++) {
    c = tick(c, 1000)
    const sheet = pick(c)
    const fresh = sheet.rows.filter((row) => seen.get(row.name) !== print(row))
    for (const row of fresh) seen.set(row.name, print(row))
    lines.push(...cellsOf(c, info.id, { ...sheet, rows: fresh }, look).slice(1))
  }
  return reply(call, { c, out: `${grid(lines)}^C\nтренажёр: с -w kubectl ждёт перемен, пока не нажмёшь Ctrl+C. Показаны ${WATCH} секунд\n`, err })
}
