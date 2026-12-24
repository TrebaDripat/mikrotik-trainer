import { describe, expect, it, vi } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { runtimeOf } from '@/core/router/runtime'
import type { WbWindow } from '@/store/winbox'
import type { Snapshot, StepAction } from '../engine/types'
import { aimAt, wayInWords } from './aim'

// Свой маленький реестр: здесь проверяются слова бирки, а не настоящие окна.
vi.mock('../config/registry', async () => {
  const { ifaceOptions, plain } = await import('../config/options')
  const { MENU } = await import('../config/menu')
  const fields = [
    { kind: 'text', key: 'port', label: 'Dst. Port', hint: '' },
    { kind: 'select', key: 'iface', label: 'Interface', hint: '', options: (ctx: Snapshot) => ifaceOptions(ctx) },
    { kind: 'select', key: 'next', label: 'Next Pool', hint: '', options: () => [{ value: '', label: '' }, ...plain('pool1')] },
    { kind: 'check', key: 'log', label: 'Log', hint: '' },
    { kind: 'checks', key: 'auth', label: 'Authentication Types', hint: '', options: [{ value: 'wpa2', label: 'WPA2 PSK' }] },
    { kind: 'multi', key: 'tagged', label: 'Tagged', hint: '', options: (ctx: Snapshot) => ifaceOptions(ctx) },
    { kind: 'multi', key: 'servers', label: 'Servers', hint: '' },
  ]
  return { MENU, WIZARDS: [], QUEST_DEFS: [], WINDOWS: [{ id: 'list', tabs: [{ id: 'rows', label: 'Rows' }] }], DIALOGS: [{ id: 'all', tabs: [{ id: 'general', label: 'General', fields }] }] }
})

function snapshot(draft: Record<string, unknown> = {}): Snapshot {
  const config = stateAfter('base', 'v6')
  const w: WbWindow = { key: 'dialog:all', kind: 'dialog', defId: 'all', x: 0, y: 0, z: 1, maximized: false, tab: 'general', selected: null, itemId: null, draft, touched: [] }
  return { config, version: 'v6', runtime: runtimeOf(config, 'v6'), windows: [w], openMenu: null, openAddMenu: null, safeMode: false, confirmed: new Set() }
}

/** Что написано на бирке и на что она показывает; onScreen - адреса, которые сейчас есть в макете. */
function tag(field: string, action: StepAction, { draft, onScreen = [] }: { draft?: Record<string, unknown>; onScreen?: string[] } = {}) {
  const target = `dlg:all/field:${field}`
  const { address, say, value } = aimAt({ target, action }, snapshot(draft), (item) => onScreen.includes(item.replace(target, '')))
  return { at: address.replace(target, ''), text: value === undefined ? say : `${say} ${value}` }
}

describe('бирка: по словам на каждое движение', () => {
  it.each<[StepAction, string]>([
    [{ do: 'click' }, 'Нажми сюда'],
    [{ do: 'dblclick' }, 'Дважды щёлкни'],
    [{ do: 'look' }, 'Посмотри сюда'],
    [{ do: 'type', value: '8080' }, 'Впиши 8080'],
    [{ do: 'type', value: '' }, 'Очисти поле'],
  ])('%o', (action, text) => {
    expect(tag('port', action)).toEqual({ at: '', text })
  })

  it('галочка: поставить, снять и одна из группы', () => {
    expect(tag('log', { do: 'check', value: true }).text).toBe('Поставь галочку')
    expect(tag('log', { do: 'check', value: false }).text).toBe('Сними галочку')
    expect(tag('auth', { do: 'check', option: 'wpa2', value: true })).toEqual({ at: '/opt:wpa2', text: 'Поставь галочку WPA2 PSK' })
  })

  it('список: пишем подпись варианта, а не его id, и переходим на сам вариант, когда список открыт', () => {
    const pick: StepAction = { do: 'select', value: 'ether1' }
    expect(tag('iface', pick)).toEqual({ at: '', text: 'Выбери ether1-wan' })
    expect(tag('iface', pick, { onScreen: ['/opt:ether1'] })).toEqual({ at: '/opt:ether1', text: 'Выбери ether1-wan' })
    expect(tag('next', { do: 'select', value: '' }).text).toBe('Очисти поле')
  })

  it('несколько значений: ведёт от строки к строке', () => {
    const both: StepAction = { do: 'multi', values: ['bridge:1', 'ether5'] }
    expect(tag('tagged', both, { draft: { tagged: [] }, onScreen: ['/more'] })).toEqual({ at: '/more', text: 'Добавь строку' })
    expect(tag('tagged', both, { draft: { tagged: [] }, onScreen: ['/more', '/item:0'] })).toEqual({ at: '/item:0', text: 'Выбери bridge-lan' })
    expect(tag('tagged', both, { draft: { tagged: ['bridge:1'] }, onScreen: ['/more', '/item:0'] })).toEqual({ at: '/more', text: 'Добавь строку' })
    expect(tag('tagged', both, { draft: { tagged: ['bridge:1'] }, onScreen: ['/item:0', '/item:1', '/item:1/opt:ether5'] })).toEqual({ at: '/item:1/opt:ether5', text: 'Выбери ether5' })
    expect(tag('tagged', both, { draft: { tagged: ['ether4', 'ether5'] }, onScreen: ['/item:0', '/item:1'] })).toEqual({ at: '/item:0', text: 'Выбери bridge-lan' })
    expect(tag('tagged', both, { draft: { tagged: ['bridge:1', 'ether5', 'ether5'] }, onScreen: ['/less:2'] })).toEqual({ at: '/less:2', text: 'Убери лишнюю строку' })
    expect(tag('servers', { do: 'multi', values: ['8.8.8.8'] }, { onScreen: ['/item:0'] }).text).toBe('Впиши 8.8.8.8')
  })

  it('перетаскивание: бирка стоит у строки, выше которой надо встать', () => {
    const aim = aimAt({ target: 'win:firewall/filter/row:filter:8', action: { do: 'drag', before: 'filter:7' } }, snapshot(), () => true)
    expect(aim).toEqual({ address: 'win:firewall/filter/row:filter:8', say: 'Перетащи выше этой строки', above: 'win:firewall/filter/row:filter:7' })
  })
})

describe('дорога к цели словами', () => {
  it.each([
    ['menu:ip', 'Нажми IP в меню слева'],
    ['menu:ip.dhcp-server', 'Выбери DHCP Server в подменю IP'],
    ['win:list/tab:rows', 'Открой вкладку Rows'],
    ['dlg:all/tab:general', 'Открой вкладку General'],
    ['win:list/rows/btn:add', 'Нажми синий плюс'],
    ['msg/ok', 'Прочитай сообщение и закрой его'],
  ])('%s', (target, words) => {
    expect(wayInWords(target, snapshot())).toBe(words)
  })
})
