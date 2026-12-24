import { beforeEach, describe, expect, it } from 'vitest'
import { addItem, findItem, ifaceById } from '@/core/router/edit'
import { stateAfter } from '@/core/router/presets'
import type { RosVersion } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { useApp } from '@/store'
import { clickTarget, confirmStep, currentSnapshot, openDialog, setField, startQuest } from '../engine/actions'
import { nextMove, playQuest, runMove } from '../engine/driver'
import { questDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

const app = () => useApp.getState()

const now = (version: RosVersion) => {
  const s = currentSnapshot()
  const { step } = questProgress(questDef('wifi', version), s)
  return { step, move: nextMove(step, s) }
}

/** Идти по квесту до поля until (или до конца), вписывая вместо подсказок своё. */
function play(version: RosVersion, { own = {}, until }: { own?: Record<string, string>; until?: string }) {
  for (let i = 0; i < 200 && app().activeQuest; i++) {
    const { step, move } = now(version)
    if (move.target === until) return
    const value = own[move.target.split('/field:')[1] ?? '']
    runMove(value !== undefined && move.action.do === 'type' ? { ...move, action: { do: 'type', value } } : move, step)
  }
}

/** Заполнить поля открытого диалога и нажать OK. */
function fill(dialog: string, fields: Record<string, unknown>) {
  for (const [key, value] of Object.entries(fields)) setField(`dlg:${dialog}/field:${key}`, value)
  clickTarget(`dlg:${dialog}/btn:ok`)
}

function load(quest: 'forward' | 'wifi', version: RosVersion) {
  app().setVersion(version)
  app().loadConfig(stateAfter(quest, version))
}

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe('квест Wi-Fi', () => {
  it.each(['v6', 'v7'] as const)('приводит роутер к эталону в %s', (version) => {
    playQuest('wifi', version)
    expect(app().config).toEqual(stateAfter('wifi', version))
    expect(app().lastCompleted).toMatchObject({ id: 'wifi', version })
  })

  it.each([
    ['v6', 'wpa2Key'],
    ['v7', 'passphrase'],
  ] as const)('принимает свой пароль и своё имя сети в %s, но не короткий пароль', (version, key) => {
    startQuest('wifi', version)
    play(version, { own: { [key]: '1234567' } })
    expect(now(version).move.target).toContain(`/field:${key}`)

    play(version, { own: { [key]: '12345678', ssid: 'Квартира 12' } })
    expect(app().completed).toEqual({ [`wifi:${version}`]: true })
    expect(JSON.stringify(app().config)).toContain('12345678')
    expect(currentSnapshot().runtime.hosts.phone).toMatchObject({ problem: null, openWifi: false })
  })

  it('держит шаг, пока ученик стирает заводское имя и печатает подсказку', () => {
    const field = 'dlg:wlan/field:ssid'
    startQuest('wifi', 'v6')
    play('v6', { until: field })
    for (const text of ['MikroTi', 'M', '', 'H', 'Hom', 'Home-', 'Home-WiF']) {
      setField(field, text)
      expect(now('v6').move).toEqual({ target: field, action: { do: 'type', value: PLAN.ssid } })
    }
    // «Home» - законченное слово: можно оставить, но сначала «Понятно».
    setField(field, 'Home')
    expect(now('v6').move).toEqual({ target: field, action: { do: 'look' } })
    confirmStep(now('v6').step.id)
    expect(now('v6').move.target).toBe('dlg:wlan/field:securityProfileId')
  })

  const half = { id: 'wifi-sec:1', name: 'sec1', authTypes: [], passphrase: '', disabled: false, comment: '' }

  it('недоделанный профиль ведёт исправить, а не завести второй', () => {
    startQuest('wifi', 'v7')
    app().changeConfig((config) => addItem(config, 'wifiSecurities', half))
    expect(questProgress(questDef('wifi', 'v7'), currentSnapshot()).mistake).toContain('Security')
    play('v7', {})
    expect(app().config).toEqual(stateAfter('wifi', 'v7'))
  })

  it('кладёт в Configuration годный профиль, даже если первым в списке лежит недоделанный', () => {
    startQuest('wifi', 'v7')
    app().changeConfig((config) => addItem(addItem(config, 'wifiSecurities', half), 'wifiSecurities', { ...stateAfter('wifi', 'v7').wifiSecurities[0]!, id: 'wifi-sec:2' }))
    play('v7', {})
    expect(app().config.wifiConfigurations[0]?.securityId).toBe('wifi-sec:2')
    expect(app().completed).toEqual({ 'wifi:v7': true })
  })
})

describe('пароль в диалогах', () => {
  it.each([
    ['security-profile', 'WPA2 PSK', { wpa2Key: '1234567' }, 'WPA2 pre-shared key needs to be 8 to 64 characters'],
    ['security-profile', 'WPA PSK', { wpaKey: '' }, 'WPA pre-shared key needs to be 8 to 64 characters'],
    ['wifi-security', 'WPA2 PSK', { passphrase: '1234567' }, 'passphrase needs to be 8 to 63 characters'],
    ['wifi-security', 'WPA3 PSK', { passphrase: '' }, 'passphrase needs to be 1 to 63 characters'],
  ])('%s не сохраняет слишком короткий ключ для %s', (dialog, auth, keys, error) => {
    const before = app().config
    openDialog(dialog)
    fill(dialog, { authTypes: [auth], ...keys })
    expect(app().message).toMatchObject({ kind: 'error', text: expect.stringContaining(error) })
    expect(app().config).toBe(before)
  })

  it('порядок галочек не зависит от того, как их ставили', () => {
    openDialog('wifi-security')
    fill('wifi-security', { authTypes: ['WPA3 PSK', 'WPA2 PSK'], passphrase: PLAN.wifiPassword })
    expect(app().config.wifiSecurities[0]?.authTypes).toEqual(['WPA2 PSK', 'WPA3 PSK'])
  })
})

describe('пустые поля в v7', () => {
  beforeEach(() => load('wifi', 'v7'))

  it.each([
    ['wifi-interface', 'wifi1'],
    ['wifi-configuration', 'wifi-cfg:1'],
    ['wifi-security', 'wifi-sec:1'],
    ['wifi-channel', 'wifi-ch:1'],
    ['wifi-datapath', 'wifi-dp:1'],
  ])('%s: OK без правок ничего не меняет', (dialog, itemId) => {
    openDialog(dialog, { itemId })
    fill(dialog, {})
    expect(app().config).toEqual(stateAfter('wifi', 'v7'))
  })

  it('открытое и снова очищенное поле опять берётся из профиля', () => {
    openDialog('wifi-interface', { itemId: 'wifi1' })
    fill('wifi-interface', { ssid: 'Другая', securityId: 'wifi-sec:1' })
    expect(ifaceById(app().config, 'wifi1')).toMatchObject({ ssid: 'Другая', securityId: 'wifi-sec:1' })
    openDialog('wifi-interface', { itemId: 'wifi1' })
    fill('wifi-interface', { ssid: '', securityId: '' })
    expect(app().config).toEqual(stateAfter('wifi', 'v7'))
  })

  it('VLAN ID в Datapath: пусто - null, иначе число от 1 до 4094', () => {
    openDialog('wifi-datapath', { itemId: 'wifi-dp:1' })
    fill('wifi-datapath', { vlanId: '5000' })
    expect(app().message?.text).toContain('out of range')
    fill('wifi-datapath', { vlanId: '20' })
    expect(app().config.wifiDatapaths[0]?.vlanId).toBe(20)
    openDialog('wifi-datapath', { itemId: 'wifi-dp:1' })
    fill('wifi-datapath', { vlanId: '' })
    expect(app().config.wifiDatapaths[0]?.vlanId).toBeNull()
  })
})

describe('виртуальная точка для гостей', () => {
  it('v6: «+» > Virtual даёт то, что нужно квесту 6', () => {
    load('wifi', 'v6')
    const goal = stateAfter('vlan', 'v6')
    openDialog('security-profile')
    fill('security-profile', { name: 'guest-wifi', mode: 'dynamic keys', authTypes: ['WPA2 PSK'], wpa2Key: PLAN.guestPassword })
    for (const target of ['menu:wireless', 'win:wireless/wifi-interfaces/btn:add', 'win:wireless/wifi-interfaces/add:virtual']) clickTarget(target)
    fill('wlan', { name: 'wlan-guest', ssid: PLAN.guestSsid, securityProfileId: 'sec-profile:2' })
    expect(app().config.securityProfiles).toEqual(goal.securityProfiles)
    expect(ifaceById(app().config, 'vap:1')).toEqual(ifaceById(goal, 'vap:1'))
  })

  it('v7: «+» на вкладке WiFi даёт то, что нужно квесту 6', () => {
    load('wifi', 'v7')
    const goal = stateAfter('vlan', 'v7')
    openDialog('wifi-security')
    fill('wifi-security', { name: 'guest-sec', authTypes: ['WPA2 PSK', 'WPA3 PSK'], passphrase: PLAN.guestPassword })
    openDialog('wifi-datapath')
    fill('wifi-datapath', { name: 'dp-guest', bridgeId: 'bridge:1', vlanId: String(PLAN.guestVlan), clientIsolation: true })
    openDialog('wifi-configuration')
    fill('wifi-configuration', { name: 'cfg-guest', mode: 'ap', ssid: PLAN.guestSsid, securityId: 'wifi-sec:2', datapathId: 'wifi-dp:2' })
    for (const target of ['menu:wifi', 'win:wifi/wifi/btn:add']) clickTarget(target)
    fill('wifi-interface', { name: 'wifi-guest', masterId: 'wifi1', configurationId: 'wifi-cfg:2' })
    for (const key of ['wifiSecurities', 'wifiDatapaths', 'wifiConfigurations'] as const) expect(app().config[key]).toEqual(goal[key])
    expect(ifaceById(app().config, 'vap:1')).toEqual(ifaceById(goal, 'vap:1'))
  })
})

describe('списки Wi-Fi', () => {
  it('само радио и занятый профиль удалить нельзя', () => {
    load('wifi', 'v6')
    const before = app().config
    for (const [tab, row] of [['wifi-interfaces', 'wlan1'], ['security-profiles', 'sec-profile:1'], ['security-profiles', 'sec-profile:default']]) {
      app().setMessage(null)
      for (const target of ['menu:wireless', `win:wireless/tab:${tab}`, `win:wireless/${tab}/row:${row}`, `win:wireless/${tab}/btn:remove`]) clickTarget(target)
      expect(app().message?.kind).toBe('error')
    }
    expect(app().config).toBe(before)
    expect(findItem(before, 'securityProfiles', 'sec-profile:1')).toBeDefined()
  })
})
