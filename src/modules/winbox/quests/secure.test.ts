import { beforeEach, describe, expect, it } from 'vitest'
import { removeItem, updateItem } from '@/core/router/edit'
import { stateAfter, stateBefore } from '@/core/router/presets'
import type { CollectionKey, ItemOf, MacAccess, RosVersion, RouterConfig } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { useApp } from '@/store'
import { clickTarget, currentCtx, currentSnapshot, openRow, openWindow, setField, startQuest } from '../engine/actions'
import { finishQuest, playQuest } from '../engine/driver'
import { questDef, windowDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

const app = () => useApp.getState()
const versions: RosVersion[] = ['v6', 'v7']
const progress = (version: RosVersion = 'v6') => questProgress(questDef('secure', version), currentSnapshot())

type Spoil = (config: RouterConfig) => RouterConfig
const set = <K extends CollectionKey>(key: K, id: string, patch: Partial<ItemOf<K>>): Spoil => (config) => updateItem(config, key, id, patch)
const drop = (key: CollectionKey, id: string): Spoil => (config) => removeItem(config, key, id)
const access = (patch: Partial<MacAccess>): Spoil => (config) => ({ ...config, macAccess: { ...config.macAccess, ...patch } })

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe.each(versions)('квест «Закрыть роутер от чужих» в %s', (version) => {
  it('проходится по порядку: сначала свой пользователь, потом admin', () => {
    const log = playQuest('secure', version)
    expect(app().config).toEqual(stateAfter('secure', version))
    expect(log[0]).toBe('Создай пользователя')
    expect(log.indexOf('Сначала проверь новый ключ')).toBeLessThan(log.indexOf('Нажми красный крестик'))
    expect(log.at(-1)).toBe('Найди drop all from WAN to router')
  })
})

/** Квест идёт, роутер уже почти готов, но испорчен. «Понятно» нажато. */
function resume(version: RosVersion, spoil: Spoil) {
  startQuest('secure', version)
  for (const stage of questDef('secure', version).stages) if (!stage.goal) for (const step of stage.steps) app().confirmStep(step.id)
  app().loadConfig(spoil(stateAfter('secure', version)))
}

describe('ошибка ученика: тренер объясняет, «Показать» исправляет', () => {
  it.each<[string, Spoil, RegExp]>([
    ['пользователь с другим именем', set('users', 'users:2', { name: 'marina' }), /называется marina/],
    ['группа read', set('users', 'users:2', { group: 'read' }), /группа read/],
    ['служба winbox выключена', set('services', 'service:winbox', { disabled: true }), /Выключена служба winbox/],
    ['заперли себя', set('services', 'service:winbox', { availableFrom: [PLAN.guestNetwork] }), /заперта и для тебя/],
    ['пустили лишних', set('services', 'service:winbox', { availableFrom: ['192.168.0.0/16'] }), /только она/],
    ['список с маленькой буквы', set('ifaceLists', 'iface-list:1', { name: 'lan' }), /называется lan/],
    ['в списке порт моста', set('ifaceListMembers', 'iface-list-member:1', { ifaceId: 'ether2' }), /порт внутри моста/],
    ['в списке провайдер', set('ifaceListMembers', 'iface-list-member:1', { ifaceId: 'ether1' }), /там провайдер/],
    ['в списке гости', set('ifaceListMembers', 'iface-list-member:1', { ifaceId: 'vlan:1' }), /там гости/],
    ['запись выключена', set('ifaceListMembers', 'iface-list-member:1', { disabled: true }), /выключена/],
    ['MAC Telnet для своих', access({ macTelnet: 'iface-list:1' }), /выбери none/],
    ['MAC WinBox закрыт совсем', access({ macWinbox: 'none' }), /и ты тоже/],
    ['роутер не виден никому', access({ discovery: 'none' }), /Neighbors/],
    ['главное правило выключено', set('filter', 'filter:4', { disabled: true }), /открыт всему интернету/],
  ])('%s', (_name, spoil, text) => {
    for (const version of versions) {
      resume(version, spoil)
      const { mistake } = progress(version)
      expect(mistake).toMatch(text)
      expect(mistake).not.toMatch(/ - |"|!(?!»)|undefined|null|unknown/)
      finishQuest()
      expect(app().config).toEqual(stateAfter('secure', version))
    }
  })

  it('короткий пароль и переименованный admin', () => {
    startQuest('secure', 'v6')
    const before = stateBefore('secure', 'v6')
    app().loadConfig({ ...before, users: [...before.users, { id: 'users:2', name: PLAN.adminName, group: 'full', password: 'qwerty', allowedAddress: [], disabled: false, comment: '' }] })
    expect(progress().mistake).toMatch(/короче 12 знаков/)
    app().loadConfig(updateItem(before, 'users', 'users:1', { name: PLAN.adminName }))
    expect(progress().mistake).toMatch(/Верни ему имя admin/)
    finishQuest()
    expect(app().config).toEqual(stateAfter('secure', 'v6'))
  })

  it('правило стёрли: зовёт Undo', () => {
    resume('v6', drop('filter', 'filter:4'))
    expect(progress().mistake).toMatch(/Undo/)
  })

  it('выключенный ssh квесту не мешает, у верного роутера замечаний нет', () => {
    resume('v7', set('services', 'service:ssh', { disabled: true }))
    expect(progress('v7')).toMatchObject({ finished: true, mistake: null })
  })
})

describe('окна', () => {
  beforeEach(() => {
    app().setVersion('v7')
    app().loadConfig(stateBefore('secure', 'v7'))
  })

  const fillUser = (values: Record<string, unknown>) => {
    openWindow('users')
    clickTarget('win:users/users/btn:add')
    for (const [key, value] of Object.entries({ name: 'marina', group: 'full', password: 'long-enough-1', confirmPassword: 'long-enough-1', ...values })) setField(`dlg:user/field:${key}`, value)
    clickTarget('dlg:user/btn:ok')
  }

  it.each([
    [{ name: '' }, /name can not be empty/],
    [{ name: 'admin' }, /already have user/],
    [{ name: '-marina' }, /can contain only/],
    [{ group: '' }, /group/],
    [{ confirmPassword: 'long-enough-2' }, /passwords do not match/],
    [{ allowedAddress: ['офис'] }, /Error in Allowed Address/],
  ])('New User не принимает %j', (values, text) => {
    fillUser(values)
    expect(app().message?.text).toMatch(text)
    expect(app().config.users).toHaveLength(1)
  })

  it('последнего с полными правами не выключить, не удалить и не понизить', () => {
    openWindow('users')
    clickTarget('win:users/users/row:users:1')
    for (const button of ['disable', 'remove']) {
      clickTarget(`win:users/users/btn:${button}`)
      expect(app().message?.text).toContain('user is last one with full access permissions')
      clickTarget('msg/ok')
    }
    openRow('win:users/users/row:users:1')
    clickTarget('dlg:user/btn:disable')
    expect(app().config.users[0]?.disabled).toBe(false)
    setField('dlg:user/field:group', 'read')
    clickTarget('dlg:user/btn:ok')
    expect(app().message?.text).toContain('user is last one with full access permissions')
  })

  it('службу не удалить, зато можно выключить', () => {
    openWindow('services')
    clickTarget('win:services/services/row:service:www')
    clickTarget('win:services/services/btn:remove')
    expect(app().message?.text).toMatch(/can not remove/)
    clickTarget('win:services/services/btn:disable')
    expect(app().config.services.find((service) => service.name === 'www')?.disabled).toBe(true)
  })

  it('имя встроенного списка занято, а встроенные строки не меняются', () => {
    openWindow('iface-lists')
    clickTarget('win:iface-lists/lists/btn:add')
    setField('dlg:iface-list/field:name', 'static')
    clickTarget('dlg:iface-list/btn:ok')
    expect(app().message?.text).toMatch(/already have/)
    const rows = (version: RosVersion) => windowDef('iface-lists').tabs[0]!.list!.rows({ ...currentCtx(), version }).map((row) => row.id)
    expect(rows('v6')).toEqual(['all', 'none', 'dynamic'])
    expect(rows('v7')).toEqual(['all', 'none', 'dynamic', 'static'])
  })
})
