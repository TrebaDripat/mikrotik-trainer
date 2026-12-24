import { describe, expect, it } from 'vitest'
import { addItem, moveBefore, removeItem, updateItem } from '@/core/router/edit'
import { filterRule, natRule, stateAfter } from '@/core/router/presets'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { runProbe } from '@/core/sim/evaluate'
import { TICKETS, type TicketId } from '@/shared/tickets'
import { TICKET_DEFS } from './data'
import { canBeIn, linesFor, ticketDef, ticketState } from './engine'

type Change = (config: RouterConfig, version: RosVersion) => RouterConfig

/** Каждая заявка в каждой версии, где такая поломка бывает. */
const cases = TICKET_DEFS.flatMap((ticket) => (['v6', 'v7'] as const).filter((version) => canBeIn(ticket, version)).map((version) => ({ name: `${ticket.id}, ${version}`, ticket, version })))
const broken = (id: TicketId, version: RosVersion) => {
  const ticket = ticketDef(id)!
  return ticket.breakIt(stateAfter(ticket.base, version), version)
}
const after = (id: TicketId, version: RosVersion, fix: Change) => ticketState(ticketDef(id)!, fix(broken(id, version), version), version)

it('написаны все заявки из оглавления', () => {
  expect(TICKET_DEFS.map((ticket) => ticket.id)).toEqual(TICKETS.map((ticket) => ticket.id))
})

describe.each(cases)('$name', ({ ticket, version }) => {
  const before = stateAfter(ticket.base, version)
  const now = ticket.breakIt(before, version)
  const ok = (id: (typeof ticket.solved)[number], config: RouterConfig) => runProbe(id, config, version).ok

  it('сломано ровно то, что обещано, а починка всё возвращает', () => {
    expect(ticketState(ticket, before, version)).toEqual({ failed: [], careless: null, ready: true })
    expect(ticket.solved.filter((id) => ok(id, now))).toEqual([])
    expect(ticket.keep.filter((id) => !ok(id, now))).toEqual([])
    expect(ticketState(ticket, now, version).ready).toBe(false)
  })

  it('слова на месте: что известно, три подсказки, разбор', () => {
    const [known, path] = [linesFor(ticket.known, version), linesFor(ticket.debrief.path, version)]
    expect(known.length).toBeGreaterThanOrEqual(2)
    expect(new Set(ticket.hints(version)).size).toBe(3)
    expect(path.length).toBeGreaterThanOrEqual(3)
    const texts = [...known, ...ticket.hints(version), ticket.debrief.cause, ...path, ticket.debrief.prevent]
    for (const text of texts) {
      expect(text).not.toMatch(/ - |!|"| {2}/)
      expect(text.split('`').length % 2).toBe(1)
    }
  })
})

/** Верный ремонт руками, не возвратом к старым настройкам. */
const REPAIRS: Partial<Record<TicketId, Change>> = {
  'pool-empty': (config) => updateItem(config, 'pools', 'pool:1', { ranges: '192.168.88.100-192.168.88.200' }),
  'two-defaults': (config) => removeItem(removeItem(config, 'routes', 'route:1'), 'routes', 'route:2'),
  cleanup: (config) => addItem(config, 'nat', natRule(config, { outIfaceId: 'ether1', action: 'masquerade' })),
  'rule-order': (config) => moveBefore(config, 'filter', 'filter:7', null),
  'camera-moved': (config) => addItem(config, 'leases', { id: 'lease:9', address: '192.168.88.50', mac: 'B8:27:EB:44:55:66', serverId: 'dhcp:1', disabled: false, comment: '' }),
  // Разрешение можно не двигать, а сузить: гостям только в интернет.
  'guest-sees': (config) => updateItem(config, 'filter', config.filter.find((rule) => rule.comment === 'internet for guests')!.id, { outIfaceId: 'ether1' }),
  'vpn-closed': (config) => moveBefore(config, 'filter', 'filter:4', 'filter:5'),
}

describe('честный ремонт засчитывается', () => {
  it.each(Object.keys(REPAIRS) as TicketId[])('%s', (id) => {
    for (const version of ['v6', 'v7'] as const) expect(after(id, version, REPAIRS[id]!)).toEqual({ failed: [], careless: null, ready: true })
  })
})

/** «Починил» так, что стало хуже. */
const LAZY: [string, TicketId, Change][] = [
  ['запрет удалён вместе с защитой', 'rule-order', (config) => removeItem(config, 'filter', 'filter:7')],
  ['разрешено всё подряд', 'rule-order', (config) => ({ ...config, filter: [filterRule(config, { chain: 'forward', action: 'accept' }), ...config.filter.filter((rule) => rule.id !== 'filter:9')] })],
  ['запрет роутера выключен', 'vpn-closed', (config) => updateItem(config, 'filter', 'filter:4', { disabled: true })],
  ['весь Firewall стёрт', 'vpn-closed', (config) => ({ ...config, filter: [] })],
  ['весь Firewall стёрт', 'names', (config) => ({ ...config, filter: [], dns: { ...config.dns, allowRemoteRequests: true } })],
  ['masquerade без Out. Interface', 'cleanup', (config) => addItem(config, 'nat', natRule(config, { action: 'masquerade' }))],
  ['маршруты «turbo» исправлены, а не убраны', 'two-defaults', (config) => ({ ...config, routes: config.routes.map((route) => ({ ...route, gateway: '203.0.113.1' })) })],
  ['в пуле один новый адрес', 'pool-empty', (config) => updateItem(config, 'pools', 'pool:1', { ranges: '192.168.88.100-192.168.88.106' })],
  ['под лимитом и гости, и офис', 'guests-eat', (config) => addItem(config, 'queues', { ...config.queues[0]!, id: 'queue:2', target: '192.168.20.0/24' })],
  ['пароль как у гостей', 'open-wifi', (config, version) => (version === 'v6' ? updateItem(config, 'ifaces', 'wlan1', { securityProfileId: 'sec-profile:2' }) : updateItem(config, 'wifiConfigurations', 'wifi-cfg:1', { securityId: 'wifi-sec:2' }))],
]

describe('ленивый ремонт не засчитывается', () => {
  it.each(LAZY)('%s: %s', (_name, id, fix) => {
    for (const version of ['v6', 'v7'] as const) {
      const state = after(id, version, fix)
      expect(state.ready).toBe(false)
      expect(state.careless ?? state.failed[0]?.summary).toBeTruthy()
    }
  })

  it('слабый пароль Wi-Fi не проходит', () => {
    const fix: Change = (config) => updateItem(updateItem(config, 'ifaces', 'wlan1', { securityProfileId: 'sec-profile:1' }), 'securityProfiles', 'sec-profile:1', { wpa2Key: '12345678' })
    expect(after('open-wifi', 'v6', fix).careless).toContain('подбирают первым')
  })
})
