import { beforeEach, describe, expect, it } from 'vitest'
import { addItem, findItem } from '@/core/router/edit'
import { stateAfter } from '@/core/router/presets'
import type { Item } from '@/core/router/types'
import { useApp } from '@/store'
import { DIALOGS, WINDOWS } from '../config/registry'
import { clickTarget, currentCtx, currentSnapshot, openDialog, openWindow, saveComment, setField, startQuest } from './actions'
import { nextMove, playQuest } from './driver'
import { questDef, windowDef } from './lookup'
import { questProgress } from './progress'

const app = () => useApp.getState()
const now = () => {
  const s = currentSnapshot()
  const { step } = questProgress(questDef('nat', 'v6'), s)
  return { title: step.title, at: nextMove(step, s).target }
}

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe('квест NAT', () => {
  it.each(['v6', 'v7'] as const)('проходится от меню до готового правила в %s', (version) => {
    const log = playQuest('nat', version)
    expect(app().config).toEqual(stateAfter('nat', version))
    expect(app().completed).toEqual({ [`nat:${version}`]: true })
    expect(app().lastCompleted).toMatchObject({ id: 'nat', version, seq: 1 })
    expect(log).toEqual(['Создай правило NAT', 'Chain: srcnat', 'Out. Interface: ether1-wan', 'Action: masquerade', 'Нажми OK', 'Найди строку masquerade'])
  })

  it('ведёт по меню, вкладкам и полям', () => {
    startQuest('nat', 'v6')
    expect(now().at).toBe('menu:ip')
    clickTarget('menu:ip')
    expect(now().at).toBe('menu:ip.firewall')
    clickTarget('menu:ip.firewall')
    // Firewall открывается на Filter Rules: сначала ведём на нужную вкладку.
    expect(now().at).toBe('win:firewall/tab:nat')
    clickTarget('win:firewall/tab:nat')
    clickTarget('win:firewall/nat/btn:add')
    expect(now()).toEqual({ title: 'Chain: srcnat', at: 'dlg:nat-rule/field:chain' })
    setField('dlg:nat-rule/field:chain', 'srcnat')
    setField('dlg:nat-rule/field:outIfaceId', 'ether1')
    expect(now()).toEqual({ title: 'Action: masquerade', at: 'dlg:nat-rule/tab:action' })
  })

  it('закрытый диалог возвращает к кнопке «+», а ранний OK не сохраняет половину правила', () => {
    startQuest('nat', 'v6')
    for (const target of ['menu:ip', 'menu:ip.firewall', 'win:firewall/tab:nat', 'win:firewall/nat/btn:add']) clickTarget(target)
    clickTarget('dlg:nat-rule/btn:ok')
    expect(app().config.nat).toHaveLength(0)
    expect(app().nudge?.text).toContain('Chain: srcnat')
    clickTarget('dlg:nat-rule/btn:cancel')
    expect(now().at).toBe('win:firewall/nat/btn:add')
  })
})

describe('переключатель версий', () => {
  const lists = () => app().windows.map((w) => [w.key, w.tab])

  it('меняет Wireless на WiFi и открывает ту же по смыслу вкладку, остальные списки оставляет', () => {
    for (const target of ['menu:bridge', 'win:bridge/tab:ports', 'menu:wireless', 'win:wireless/tab:security-profiles', 'bar:version']) clickTarget(target)
    expect(app().version).toBe('v7')
    expect(lists()).toEqual([['window:bridge', 'ports'], ['window:wifi', 'security']])
    clickTarget('bar:version')
    expect(lists()).toEqual([['window:bridge', 'ports'], ['window:wireless', 'security-profiles']])
  })

  it('вкладки-пары есть в обоих окнах', () => {
    for (const id of ['wireless', 'wifi']) {
      const { tabs, counterpart, counterpartTabs = {} } = windowDef(id)
      const [here, there] = [tabs, windowDef(counterpart!).tabs].map((list) => list.map((tab) => tab.id))
      expect(here).toEqual(expect.arrayContaining(Object.keys(counterpartTabs)))
      expect(there).toEqual(expect.arrayContaining(Object.values(counterpartTabs)))
    }
  })
})

describe('окна', () => {
  it('ошибка RouterOS показывается и ничего не сохраняет', () => {
    for (const target of ['menu:ip', 'menu:ip.firewall', 'win:firewall/nat/btn:add']) clickTarget(target)
    setField('dlg:nat-rule/field:action', 'masquerade')
    clickTarget('dlg:nat-rule/btn:ok')
    expect(app().message).toMatchObject({ kind: 'error' })
    expect(app().config.nat).toHaveLength(0)
  })

  it('кнопки списка выключают, удаляют, а Undo возвращает', () => {
    app().loadConfig(stateAfter('nat', 'v6'))
    for (const target of ['menu:ip', 'menu:ip.firewall', 'win:firewall/tab:nat', 'win:firewall/nat/row:nat:1', 'win:firewall/nat/btn:disable']) clickTarget(target)
    expect(app().config.nat[0]?.disabled).toBe(true)
    clickTarget('win:firewall/nat/btn:remove')
    expect(app().config.nat).toHaveLength(0)
    clickTarget('bar:undo')
    expect(app().config.nat).toHaveLength(1)
  })
})

/** Галочка, крестик и комментарий меняют запись сразу, а диалог в это время хранит свой черновик. */
describe('открытый диалог не спорит со списком', () => {
  it.each(DIALOGS.filter((def) => def.collection).map((def) => def.id))('%s: подпись и выключение переживают OK', (id) => {
    const def = DIALOGS.find((item) => item.id === id)!
    const collection = def.collection!
    let checked = 0
    for (const version of ['v6', 'v7'] as const) {
      app().setVersion(version)
      app().loadConfig(addItem(stateAfter('care', version), 'routes', { id: 'route:1', dstAddress: '10.0.0.0/8', gateway: '203.0.113.1', distance: 1, checkGateway: '', disabled: false, comment: '' }))
      // Последнего пользователя с полными правами выключить нельзя, поэтому берём того, кто уже выключен.
      const items = (app().config[collection] as Item[]).filter(({ id: itemId }) => def.load?.(itemId, currentCtx()))
      const item = id === 'user' ? items.find(({ disabled }) => disabled) : items[0]
      const host = WINDOWS.find((w) => (!w.versions || w.versions.includes(version)) && w.tabs.some((tab) => tab.list?.collection === collection))
      if (!item || !host) continue
      const { id: tabId, list } = host.tabs.find((tab) => tab.list?.collection === collection)!
      openWindow(host.id, tabId)
      openDialog(id, { itemId: item.id })
      clickTarget(`dlg:${id}/btn:comment`)
      saveComment('подпись')
      clickTarget(`win:${host.id}/${tabId}/row:${item.id}`)
      clickTarget(`win:${host.id}/${tabId}/btn:disable`)
      clickTarget(`dlg:${id}/btn:ok`)
      expect(app().message).toBeNull()
      expect(findItem(app().config, collection, item.id)).toEqual({ ...item, comment: 'подпись', disabled: !list!.alwaysOn })
      checked++
    }
    expect(checked).toBeGreaterThan(0)
  })
})
