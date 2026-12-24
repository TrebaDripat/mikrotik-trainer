import { beforeEach, describe, expect, it } from 'vitest'
import { addItem, moveBefore, removeItem, updateItem } from '@/core/router/edit'
import { filterRule, natRule, stateAfter, stateBefore, WAN_DROP_RULE } from '@/core/router/presets'
import type { FilterRule, NatRule, RosVersion, RouterConfig } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { useApp } from '@/store'
import { clickTarget, currentCtx, currentSnapshot, dragRow, openRow, openWindow, setField, setNegation, startQuest } from '../engine/actions'
import { playQuest } from '../engine/driver'
import { questDef, windowDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

const app = () => useApp.getState()
const versions: RosVersion[] = ['v6', 'v7']
const progress = () => {
  const { stage, step, mistake } = questProgress(questDef('forward', 'v6'), currentSnapshot())
  return { stage: stage.id, title: step.title, mistake }
}
const rows = (tab: string) => windowDef('firewall').tabs.find((item) => item.id === tab)!.list!.rows(currentCtx())

const done = stateAfter('forward', 'v6')
const goodNat = done.nat.at(-1)!
const pass = done.filter.find((rule) => rule.dstPort === PLAN.forwardInnerPort)!
/** Базовые правила ученик уже прочитал. */
const readAll = () => questDef('forward', 'v6').stages.find((stage) => stage.id === 'read')!.steps.forEach((step) => app().confirmStep(step.id))

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe.each(versions)('квест «Проброс порта» в %s', (version) => {
  it('проходится от правила NAT до порядка в Filter Rules', () => {
    const log = playQuest('forward', version)
    expect(app().config).toEqual(stateAfter('forward', version))
    expect(app().completed).toEqual({ [`forward:${version}`]: true })
    expect(log[0]).toBe('Создай правило NAT')
    expect(log).toContain('Dst. Port: 80, а не 8080')
    expect(log.at(-1)).toBe('Перетащи accept выше «drop all from WAN to LAN»')
  })
})

describe('квест объясняет классические ошибки', () => {
  beforeEach(() => startQuest('forward', 'v6'))

  const withNat = (patch: Partial<NatRule>) => (config: RouterConfig) => addItem(config, 'nat', { ...natRule(config, goodNat), id: 'nat:2', ...patch })
  const withPass = (patch: Partial<FilterRule>) => (config: RouterConfig) => addItem(withNat({})(config), 'filter', { ...filterRule(config, pass), id: 'filter:8', ...patch })

  it.each<[string, Partial<NatRule>, RegExp]>([
    ['srcnat вместо dstnat', { chain: 'srcnat', action: 'src-nat' }, /srcnat.*Chain: dstnat/],
    ['пустой To Addresses', { toAddresses: '' }, /To Addresses пустое/],
    ['не та камера', { toAddresses: '192.168.88.51' }, /192[.]168[.]88[.]51.*192[.]168[.]88[.]50/],
    ['забыт To Ports', { toPorts: '' }, /порт 80.*на 8080/],
    ['снаружи не тот порт', { dstPort: '80' }, /порт 8080/],
    ['нет In. Interface', { inIfaceId: '' }, /ether1-wan/],
    ['случайный «!»', { not: ['dstPort'] }, /«!»/],
    ['правило выключено', { disabled: true }, /выключена/],
  ])('NAT: %s', (_name, patch, text) => {
    app().changeConfig(withNat(patch))
    expect(progress()).toMatchObject({ stage: 'nat', mistake: expect.stringMatching(text) })
  })

  it.each<[string, Partial<FilterRule>, RegExp]>([
    ['порт 8080 в фильтре', { dstPort: '8080' }, /8080.*Сначала роутер переклеивает адрес, потом проверяет.*80/],
    ['белый адрес в фильтре', { dstAddress: PLAN.wanAddress }, /белый адрес/],
    ['цепочка input', { chain: 'input' }, /forward/],
    ['drop вместо accept', { action: 'drop' }, /accept/],
    ['дверь нараспашку', { dstAddress: '', dstPort: '', protocol: '' }, /узким/],
  ])('Filter: %s', (_name, patch, text) => {
    app().changeConfig(withPass(patch))
    readAll()
    expect(progress()).toMatchObject({ stage: 'pass', mistake: expect.stringMatching(text) })
  })

  it('пропуск под запретом не считается, а выключенный запрет — тоже ошибка', () => {
    app().changeConfig(withPass({}))
    readAll()
    expect(progress()).toMatchObject({ stage: 'order', mistake: expect.stringContaining('первым подходит запрет') })
    app().changeConfig((config) => updateItem(config, 'filter', WAN_DROP_RULE, { disabled: true }))
    expect(progress().mistake).toContain('Undo')
    app().undo()
    openWindow('firewall', 'filter')
    dragRow('win:firewall/filter/row:filter:8', WAN_DROP_RULE)
    expect(app().completed).toEqual({ 'forward:v6': true })
    expect(app().config).toEqual(done)
  })

  it('пока всё верно, замечаний нет', () => {
    expect(progress()).toMatchObject({ stage: 'nat', mistake: null })
    app().changeConfig(withNat({}))
    expect(progress()).toMatchObject({ stage: 'read', mistake: null })
    readAll()
    expect(progress()).toMatchObject({ stage: 'pass', mistake: null })
  })
})

describe('списки и диалоги правил', () => {
  beforeEach(() => {
    app().loadConfig(stateBefore('forward', 'v6'))
    openWindow('firewall')
  })

  it('Filter Rules — первая вкладка, в строках видны условия', () => {
    expect(app().windows[0]?.tab).toBe('filter')
    expect(rows('filter')).toHaveLength(7)
    expect(rows('filter')[0]).toMatchObject({ comment: 'accept established,related,untracked', icon: 'row-accept', cells: { n: '0', chain: 'input', state: 'established,related,untracked' } })
    expect(rows('filter')[6]).toMatchObject({ id: WAN_DROP_RULE, icon: 'row-drop', cells: { action: 'drop', inIface: 'ether1-wan' } })
  })

  it('правило на порт внутри моста красное и само говорит почему', () => {
    app().changeConfig((config) => updateItem(config, 'filter', WAN_DROP_RULE, { inIfaceId: 'ether2' }))
    expect(rows('filter')[6]).toMatchObject({
      flags: 'I',
      invalid: true,
      comment: 'drop all from WAN to LAN; in/out-interface matcher not possible when interface (ether2) is slave - use master instead (bridge-lan)',
    })
    app().changeConfig((config) => removeItem(config, 'ifaces', 'ether2'))
    expect(rows('filter')[6]).toMatchObject({ invalid: true, cells: { inIface: 'unknown' } })
  })

  it('поля, которые WinBox прячет, в правило не попадают', () => {
    clickTarget('win:firewall/nat/btn:add')
    setField('dlg:nat-rule/field:protocol', 'tcp')
    setField('dlg:nat-rule/field:dstPort', '8080')
    setNegation('dlg:nat-rule/field:dstPort', true)
    setField('dlg:nat-rule/field:action', 'dst-nat')
    setField('dlg:nat-rule/field:toAddresses', PLAN.cameraAddress)
    setField('dlg:nat-rule/field:action', 'accept')
    setField('dlg:nat-rule/field:protocol', 'icmp')
    clickTarget('dlg:nat-rule/btn:ok')
    expect(app().config.nat.at(-1)).toMatchObject({ action: 'accept', protocol: 'icmp', dstPort: '', toAddresses: '', not: [] })
  })

  it.each([
    ['nat-rule', 'dstAddress', '192.168.88', 'Error in Dst. Address - ip address expected!'],
    ['filter-rule', 'srcAddress', '192.168.88.1/24', 'Error in Src. Address - ip address expected!'],
    ['filter-rule', 'dstPort', 'http', 'Error in Dst. Port - integer expected!'],
    ['nat-rule', 'dstPort', '99999', 'Error in Dst. Port - integer expected!'],
  ])('%s: в поле %s нельзя вписать %s', (dialog, field, value, text) => {
    const list = dialog === 'nat-rule' ? 'nat' : 'filter'
    const count = app().config[list].length
    clickTarget(`win:firewall/${list}/btn:add`)
    setField(`dlg:${dialog}/field:protocol`, 'tcp')
    setField(`dlg:${dialog}/field:${field}`, value)
    clickTarget(`dlg:${dialog}/btn:ok`)
    expect(app().message).toEqual({ kind: 'error', text })
    expect(app().config[list]).toHaveLength(count)
  })

  it.each(['192.168.88.0/24', '192.168.88.10-192.168.88.20', '192.168.88.50'])('адрес %s в правиле годится', (value) => {
    openRow(`win:firewall/filter/row:${WAN_DROP_RULE}`)
    setField('dlg:filter-rule/field:srcAddress', value)
    clickTarget('dlg:filter-rule/btn:ok')
    expect(app().message).toBeNull()
    expect(app().config.filter.at(-1)?.srcAddress).toBe(value)
  })

  it('Out. Interface в input не годится, ответ как у RouterOS', () => {
    clickTarget('win:firewall/filter/btn:add')
    setField('dlg:filter-rule/field:chain', 'input')
    setField('dlg:filter-rule/field:outIfaceId', 'ether1')
    clickTarget('dlg:filter-rule/btn:ok')
    expect(app().message?.text).toBe("Couldn't add New Firewall Rule - outgoing interface matching not possible in input and prerouting chains (6)")
  })

  it('перестановка строк меняет порядок правил', () => {
    dragRow(`win:firewall/filter/row:${WAN_DROP_RULE}`, 'filter:1')
    expect(app().config).toEqual(moveBefore(stateBefore('forward', 'v6'), 'filter', WAN_DROP_RULE, 'filter:1'))
  })
})
