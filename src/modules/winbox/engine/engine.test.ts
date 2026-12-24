import { beforeEach, describe, expect, it } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { useApp } from '@/store'
import { clickTarget, currentSnapshot, setField, startQuest } from './actions'
import { nextMove, playQuest } from './driver'
import { questDef } from './lookup'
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
    clickTarget('win:firewall/nat/btn:add')
    expect(now()).toEqual({ title: 'Chain: srcnat', at: 'dlg:nat-rule/field:chain' })
    setField('dlg:nat-rule/field:chain', 'srcnat')
    setField('dlg:nat-rule/field:outIfaceId', 'ether1')
    expect(now()).toEqual({ title: 'Action: masquerade', at: 'dlg:nat-rule/tab:action' })
  })

  it('закрытый диалог возвращает к кнопке «+», а ранний OK не сохраняет половину правила', () => {
    startQuest('nat', 'v6')
    for (const target of ['menu:ip', 'menu:ip.firewall', 'win:firewall/nat/btn:add']) clickTarget(target)
    clickTarget('dlg:nat-rule/btn:ok')
    expect(app().config.nat).toHaveLength(0)
    expect(app().nudge?.text).toContain('Chain: srcnat')
    clickTarget('dlg:nat-rule/btn:cancel')
    expect(now().at).toBe('win:firewall/nat/btn:add')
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
    for (const target of ['menu:ip', 'menu:ip.firewall', 'win:firewall/nat/row:nat:1', 'win:firewall/nat/btn:disable']) clickTarget(target)
    expect(app().config.nat[0]?.disabled).toBe(true)
    clickTarget('win:firewall/nat/btn:remove')
    expect(app().config.nat).toHaveLength(0)
    clickTarget('bar:undo')
    expect(app().config.nat).toHaveLength(1)
  })
})
