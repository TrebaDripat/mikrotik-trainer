import type { Result } from '@/core/shell/types'
import { kindByName } from '../kinds'
import type { Cluster, KubeEvent } from '../types'
import { age, grid, picker, refuse, reply, type Call } from './call'

/** События: что кластер делал и почему. */

/** 4s (x5 over 2m) - последний раз, сколько раз и за какое время. */
export const spanOf = (c: Cluster, { at, first = at, count }: KubeEvent) => (count > 1 ? `${age(c.now - at)} (x${count} over ${age(c.now - first)})` : age(c.now - at))
export const eventsOf = (c: Cluster, object: string) => c.events.filter((event) => event.object === object).sort((a, b) => a.at - b.at)

/** Отбор по полям события: type=Warning, involvedObject.name=… */
function fieldFilter(text: string | undefined): (event: KubeEvent) => boolean {
  const rules = (text ?? '').split(',').filter(Boolean).map((rule) => /^(.+?)(!=|==|=)(.*)$/.exec(rule) ?? [])
  return (event) =>
    rules.every(([, key = '', sign, value]) => {
      const [kind = '', name = ''] = event.object.split('/')
      const own: Record<string, string> = { type: event.type, reason: event.reason, 'involvedObject.name': name, 'involvedObject.kind': kindByName(kind)?.kind ?? kind }
      return (own[key] === value) !== (sign === '!=')
    })
}

const EMPTY = 'No resources found in default namespace.\n'

/** kubectl get events: порядок по имени объекта, а не по времени. Чтобы был по времени, просят --sort-by. */
export function getEvents(call: Call): Result {
  const { c, opts } = call
  const sort = opts.get('--sort-by')
  const wide = opts.get('-o', '--output') === 'wide'
  if (!picker(opts.get('-l', '--selector'))({})) return reply(call, { err: EMPTY })
  const list = c.events.filter(fieldFilter(opts.get('--field-selector')))
  const name = (event: KubeEvent) => event.object.split('/')[1] ?? ''
  if (sort !== undefined && !/^\{?\.?(lastTimestamp|firstTimestamp|metadata\.creationTimestamp)\}?$/.test(sort)) return refuse(call, `тренажёр: события здесь сортируются только по времени: --sort-by=.lastTimestamp\n`)
  if (sort === undefined) list.sort((a, b) => (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : (a.first ?? a.at) - (b.first ?? b.at)))
  else list.sort((a, b) => (/last/.test(sort) ? a.at - b.at : (a.first ?? a.at) - (b.first ?? b.at)))
  if (list.length === 0) return reply(call, { err: EMPTY })
  const head = ['LAST SEEN', 'TYPE', 'REASON', 'OBJECT', ...(wide ? ['SUBOBJECT', 'SOURCE'] : []), 'MESSAGE', ...(wide ? ['FIRST SEEN', 'COUNT'] : [])]
  const rows = list.map((event) => [age(c.now - event.at), event.type, event.reason, event.object, ...(wide ? ['', event.from ?? ''] : []), event.message, ...(wide ? [age(c.now - (event.first ?? event.at)), String(event.count)] : [])])
  return reply(call, { out: grid(opts.has('--no-headers') ? rows : [head, ...rows]) })
}

/** kubectl events: по времени, со счётчиками, вид объекта с большой буквы. */
export function listEvents(call: Call): Result {
  const { c, opts } = call
  const [kind = '', name = ''] = (opts.get('--for') ?? '').split('/')
  const target = kindByName(kind)?.one.split('.')[0]
  const types = opts.get('--types')?.split(',')
  const list = c.events
    .filter((event) => (!kind || event.object === `${target}/${name}`) && (!types || types.includes(event.type)))
    .sort((a, b) => a.at - b.at)
  if (list.length === 0) return reply(call, { err: 'No events found in default namespace.\n' })
  const shown = (object: string) => {
    const [word = '', rest = ''] = object.split('/')
    return `${kindByName(word)?.kind ?? word}/${rest}`
  }
  return reply(call, { out: grid([['LAST SEEN', 'TYPE', 'REASON', 'OBJECT', 'MESSAGE'], ...list.map((event) => [spanOf(c, event), event.type, event.reason, shown(event.object), event.message])]) })
}
