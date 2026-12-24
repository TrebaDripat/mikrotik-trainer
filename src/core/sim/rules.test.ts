import { describe, expect, it } from 'vitest'
import { addItem, updateItem } from '@/core/router/edit'
import { filterRule, natRule, stateAfter } from '@/core/router/presets'
import type { FilterRule, NatRule, RouterConfig } from '@/core/router/types'
import { applyDstNat, applySrcNat, misses, portHit, runFilter, type Packet } from './rules'
import { worldOf } from './world'

const base: RouterConfig = { ...stateAfter('dhcp', 'v6'), filter: [], nat: [] }
const world = worldOf(base, 'v6')

/** Ноутбук открывает сайт по https. */
const web: Packet = { src: '192.168.88.254', dst: '198.51.100.20', protocol: 'tcp', srcPort: 51514, dstPort: 443, inIfaceId: 'bridge:1', outIfaceId: 'ether1', state: 'new', natState: [] }

const withFilter = (...rules: Partial<FilterRule>[]) => worldOf(rules.reduce((config, rule) => addItem(config, 'filter', filterRule(config, rule)), base), 'v6')
const withNat = (...rules: Partial<NatRule>[]) => worldOf(rules.reduce((config, rule) => addItem(config, 'nat', natRule(config, rule)), base), 'v6')
const missed = (rule: Partial<FilterRule>, packet: Partial<Packet> = {}) => misses(filterRule(base, rule), 'forward', { ...web, ...packet }, world)

describe('порты', () => {
  it.each([
    ['80', 80, true],
    ['80', 8080, false],
    ['80,443', 443, true],
    ['8000-8100', 8080, true],
    ['8000-8100', 8101, false],
    ['22, 8000 - 8100', 8000, true],
    ['http', 80, null],
    ['80-', 80, null],
  ])('«%s» и порт %i -> %s', (text, port, hit) => expect(portHit(text, port)).toBe(hit))
})

describe('условия правила', () => {
  it('пустое правило подходит любому пакету', () => expect(missed({})).toEqual([]))

  it.each<[string, Partial<FilterRule>, string[]]>([
    ['сеть с маской', { srcAddress: '192.168.88.0/24' }, []],
    ['чужая сеть', { srcAddress: '192.168.20.0/24' }, ['srcAddress']],
    ['диапазон адресов', { srcAddress: '192.168.88.200-192.168.88.254' }, []],
    ['один адрес', { dstAddress: '198.51.100.20' }, []],
    ['не та цепочка', { chain: 'input' }, ['chain']],
    ['не тот протокол', { protocol: 'udp', dstPort: '443' }, ['protocol']],
    ['интерфейсы', { inIfaceId: 'bridge:1', outIfaceId: 'ether1' }, []],
    ['состояние', { connectionState: ['established', 'related'] }, ['connectionState']],
    ['одно из состояний', { connectionState: ['established', 'new'] }, []],
    ['NAT State', { connectionNatState: ['dstnat'] }, ['connectionNatState']],
  ])('%s', (_name, rule, wrong) => expect(missed(rule)).toEqual(wrong))

  it('«!» переворачивает условие, но не помогает нечитаемому значению', () => {
    expect(missed({ outIfaceId: 'ether1', not: ['outIfaceId'] })).toEqual(['outIfaceId'])
    expect(missed({ dstAddress: '192.168.88.0/24', not: ['dstAddress'] })).toEqual([])
    expect(missed({ connectionState: ['invalid'], not: ['connectionState'] })).toEqual([])
    expect(missed({ dstAddress: 'сайт', not: ['dstAddress'] })).toEqual(['dstAddress'])
    // Закрытое поле с забытым «!» ничего не значит.
    expect(missed({ not: ['protocol'] })).toEqual([])
  })

  it('порт внутри моста и удалённый интерфейс не подходят никогда, даже с «!»', () => {
    expect(missed({ inIfaceId: 'ether2' })).toEqual(['inIfaceId'])
    expect(missed({ inIfaceId: 'ether2', not: ['inIfaceId'] })).toEqual(['inIfaceId'])
    expect(missed({ inIfaceId: 'vlan:9', not: ['inIfaceId'] })).toEqual(['inIfaceId'])
  })
})

describe('проход по списку Filter Rules', () => {
  const run = (...rules: Partial<FilterRule>[]) => {
    const { accepted, rule } = runFilter(withFilter(...rules), 'forward', web)
    return [accepted, rule?.id ?? null]
  }

  it('без правил пакет проходит', () => expect(run()).toEqual([true, null]))
  it('срабатывает первое подходящее', () => {
    expect(run({ action: 'accept' }, { action: 'drop' })).toEqual([true, 'filter:1'])
    expect(run({ action: 'drop' }, { action: 'accept' })).toEqual([false, 'filter:1'])
  })
  it('выключенное правило пропускается', () => expect(run({ action: 'drop', disabled: true })).toEqual([true, null]))
  it('reject останавливает так же, как drop', () => expect(run({ action: 'reject' })).toEqual([false, 'filter:1']))
  it('log и fasttrack connection не решают судьбу пакета', () => expect(run({ action: 'log' }, { action: 'fasttrack connection' }, { action: 'drop' })).toEqual([false, 'filter:3']))
  it('правила другой цепочки не мешают', () => expect(run({ chain: 'input', action: 'drop' })).toEqual([true, null]))
})

describe('NAT', () => {
  it('masquerade ставит адрес роутера, src-nat — вписанный, пустой To Addresses не меняет ничего', () => {
    const src = (rule: Partial<NatRule>) => applySrcNat(withNat({ outIfaceId: 'ether1', ...rule }), web, '203.0.113.10').packet.src
    expect(src({ action: 'masquerade' })).toBe('203.0.113.10')
    expect(src({ action: 'src-nat', toAddresses: '203.0.113.99' })).toBe('203.0.113.99')
    expect(src({ action: 'src-nat' })).toBe(web.src)
  })

  it('accept выше masquerade отменяет подмену', () => {
    const { packet, rule } = applySrcNat(withNat({ action: 'accept', srcAddress: '192.168.88.0/24' }, { action: 'masquerade' }), web, '203.0.113.10')
    expect([packet.src, rule?.action]).toEqual([web.src, 'accept'])
  })

  it('dst-nat меняет адрес и порт, а без To Ports порт остаётся прежним', () => {
    const knock: Packet = { ...web, src: '198.51.100.77', dst: '203.0.113.10', dstPort: 8080, inIfaceId: 'ether1', outIfaceId: '' }
    const rule = { chain: 'dstnat', protocol: 'tcp', dstPort: '8000-8100', action: 'dst-nat', toAddresses: '192.168.88.50' } as const
    expect(applyDstNat(withNat({ ...rule, toPorts: '80' }), knock, '203.0.113.10').packet).toMatchObject({ dst: '192.168.88.50', dstPort: 80, natState: ['dstnat'] })
    expect(applyDstNat(withNat(rule), knock, '203.0.113.10').packet).toMatchObject({ dst: '192.168.88.50', dstPort: 8080 })
    expect(applyDstNat(withNat({ chain: 'dstnat', action: 'redirect' }), knock, '203.0.113.10').packet.dst).toBe('203.0.113.10')
  })

  it('не находит правило на выключенном или чужом интерфейсе', () => {
    const config = updateItem(stateAfter('nat', 'v6'), 'nat', 'nat:1', { outIfaceId: 'bridge:1' })
    expect(applySrcNat(worldOf(config, 'v6'), web, '203.0.113.10').rule).toBeNull()
  })
})
