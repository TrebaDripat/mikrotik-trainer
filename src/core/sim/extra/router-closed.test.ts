import { describe, expect, it } from 'vitest'
import { addItem, moveBefore, removeItem, updateItem } from '@/core/router/edit'
import { filterRule, natRule, stateAfter, stateBefore } from '@/core/router/presets'
import type { FilterRule, RouterConfig } from '@/core/router/types'
import { runProbe } from '../evaluate'
import { routerClosed } from './router-closed'

const WALL = 'filter:4'
const closed = stateAfter('secure', 'v6')
const probe = (config: RouterConfig) => runProbe('router-closed', config, 'v6')
const noWall = (config: RouterConfig) => updateItem(config, 'filter', WALL, { disabled: true })
const service = (name: string, patch: object) => (config: RouterConfig) => updateItem(config, 'services', `service:${name}`, patch)
/** Правило встаёт первым в списке. */
const onTop = (rule: Partial<FilterRule>) => {
  const item = filterRule(closed, rule)
  return moveBefore(addItem(closed, 'filter', item), 'filter', item.id, 'filter:1')
}

describe('router-closed', () => {
  it('после квеста чужому закрыто, своему открыто', () => {
    for (const version of ['v6', 'v7'] as const) {
      expect(runProbe('router-closed', stateAfter('secure', version), version)).toMatchObject({ ok: true, stoppedAt: 'router', fix: null, summary: expect.stringContaining('правило #3 «drop all from WAN to router»') })
    }
  })

  it('появляется на схеме вместе со своим пользователем', () => {
    expect(routerClosed.applies(stateBefore('secure', 'v6'), 'v6')).toBe(false)
    expect(routerClosed.applies(closed, 'v6')).toBe(true)
    expect(probe(stateBefore('secure', 'v6'))).toMatchObject({ ok: false, summary: expect.stringContaining('Своего пользователя') })
  })

  it('правило выключено: называет открытые двери, и Available From тут не спасает', () => {
    const result = probe(noWall(closed))
    expect(result).toMatchObject({ ok: false, stoppedAt: 'router', fix: expect.stringMatching(/правило #3 выключено/) })
    expect(result.summary).toMatch(/ssh \(порт 22\), winbox \(порт 8291\), DNS \(порт 53\)/)
    expect(probe(service('telnet', { disabled: false })(noWall(closed))).summary).toMatch(/и ещё 1/)
  })

  it('открыт один DNS: тоже беда', () => {
    const only = ['ssh', 'winbox'].reduce((config, name) => service(name, { disabled: true })(config), noWall(closed))
    expect(probe(only).summary).toMatch(/достучаться: DNS \(порт 53\)/)
  })

  it('правило удалили или поставили выше него пропуск', () => {
    expect(probe(removeItem(closed, 'filter', WALL)).fix).toMatch(/«\+»: Chain input, In\. Interface ether1-wan, Action drop/)
    expect(probe(onTop({ chain: 'input', protocol: 'tcp', dstPort: '8291', action: 'accept' }))).toMatchObject({ ok: false, summary: expect.stringContaining('winbox (порт 8291)'), fix: expect.stringMatching(/#0 срабатывает раньше/) })
  })

  it('порт, проброшенный внутрь, дверью в роутер не считается', () => {
    const forward = natRule(closed, { chain: 'dstnat', protocol: 'tcp', dstPort: '22', inIfaceId: 'ether1', action: 'dst-nat', toAddresses: '192.168.88.50', toPorts: '22' })
    expect(probe(noWall(addItem(closed, 'nat', forward))).summary).not.toMatch(/ssh/)
  })

  it.each<[string, RouterConfig, RegExp, RegExp]>([
    ['служба winbox выключена', service('winbox', { disabled: true })(closed), /служба winbox выключена/, /синюю галочку/],
    ['Available From не та сеть', service('winbox', { availableFrom: ['192.168.20.0/24'] })(closed), /принимает только 192\.168\.20\.0\/24/, /192\.168\.88\.0\/24/],
    ['Firewall режет всех', onTop({ chain: 'input', action: 'drop' }), /останавливает правило #0/, /In\. Interface ether1-wan/],
    ['Allowed Address не та сеть', updateItem(closed, 'users', 'users:2', { allowedAddress: ['10.8.0.0/24'] }), /netadmin/, /Allowed Address/],
  ])('себя заперли: %s', (_name, config, summary, fix) => {
    expect(probe(config)).toMatchObject({ ok: false, stoppedAt: 'router', summary: expect.stringMatching(summary), fix: expect.stringMatching(fix) })
    expect(probe(config).hops[0]?.node).toBe('laptop')
  })
})
