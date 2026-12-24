import { beforeEach, describe, expect, it } from 'vitest'
import { updateItem } from '@/core/router/edit'
import { stateAfter } from '@/core/router/presets'
import type { RosVersion } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { useApp } from '@/store'
import { clickTarget, currentCtx, currentSnapshot, dropConnection, openRow, startQuest } from '../engine/actions'
import { finishQuest, nextMove, playQuest, runMove } from '../engine/driver'
import { questDef, windowDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

/** Как квест чинит ошибки ученика, проверяет repair.test.ts, общие требования - all.test.ts. */
const versions: RosVersion[] = ['v6', 'v7']
const app = () => useApp.getState()
const vlanRows = () => windowDef('bridge').tabs.find((tab) => tab.id === 'vlans')!.list!.rows(currentCtx())
const guest = () => currentCtx().runtime.hosts.guest

function now() {
  const s = currentSnapshot()
  const { stage, step, mistake } = questProgress(questDef('vlan', app().version), s)
  return { stage: stage.id, id: step.id, step, text: step.text, mistake, move: nextMove(step, s) }
}

/** Идти по подсказкам, пока не дойдём до шага; own - что вписать вместо подсказанного. */
function playUntil(stepId: string, own: Record<string, string> = {}) {
  for (let i = 0; i < 300 && app().activeQuest; i++) {
    const { id, step, move } = now()
    if (id === stepId) return
    const value = own[move.target.split('/field:')[1] ?? '']
    runMove(value !== undefined && move.action.do === 'type' ? { ...move, action: { do: 'type', value } } : move, step)
  }
  throw new Error(`не дошли до шага ${stepId}`)
}

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe.each(versions)('квест «VLAN и гостевой Wi-Fi» в %s', (version) => {
  it('на шагах «посмотри» текст называет тот адрес, который стоит в списке', () => {
    startQuest('vlan', version)
    if (version === 'v6') {
      // До VLAN Filtering гость сидит в домашней сети: PVID ещё ни на что не влияет.
      playUntil('filtering/before')
      expect(guest().address).toBe('192.168.88.252')
      expect(now().text).toContain(guest().address!)
    }
    playUntil('check/guest')
    expect(guest()).toMatchObject({ address: '192.168.20.254', gateway: PLAN.guestGateway, vlan: PLAN.guestVlan, problem: null })
    expect(now().text).toContain(guest().address!)
  })

  it('показывает гостевую точку там, где её поставила эта версия', () => {
    playQuest('vlan', version)
    const row = (vlan: string, dynamic: boolean) => vlanRows().find((item) => item.cells.vlanIds === vlan && item.flags === (dynamic ? 'D' : ''))
    expect(row('20', false)?.cells).toMatchObject({ currentTagged: 'bridge-lan, ether5', currentUntagged: version === 'v6' ? 'wlan-guest' : '' })
    // v7: порт Wi-Fi встал в Tagged сам, динамической строкой.
    expect(row('20', true)?.cells.currentTagged).toBe(version === 'v7' ? 'wifi-guest' : undefined)
    // Строка с номером 1, про которую рассказывает шаг проверки: дом живёт без наклеек.
    expect(row('1', true)?.cells.currentUntagged).toContain('ether2')
  })

  it('VLAN Filtering включают под страховкой, и обрыв связи возвращает к последнему этапу', () => {
    startQuest('vlan', version)
    playUntil('filtering/safe-on')
    expect(now().move.target).toBe('bar:safe')
    playUntil('check/guest')
    expect(app().safeModeBackup).not.toBeNull()

    dropConnection()
    expect(currentCtx().runtime.hosts.laptop.problem).toBeNull()
    expect(now()).toMatchObject({ stage: 'filtering', id: 'filtering/safe-on', mistake: null })

    // Страховку снимают последним движением, и настройки остаются.
    finishQuest()
    expect(app().safeModeBackup).toBeNull()
    expect(app().config).toEqual(stateAfter('vlan', version))
  })

  it('включённый раньше времени VLAN Filtering — ошибка до последнего этапа, но квест не держит', () => {
    startQuest('vlan', version)
    app().changeConfig((config) => updateItem(config, 'ifaces', 'bridge:1', { vlanFiltering: true }))
    expect(now().mistake).toContain('до него ещё далеко')
    playUntil('table/open-bridge-vlan')
    expect(now().mistake).toContain('Сними галочку')
    finishQuest()
    expect(app().config).toEqual(stateAfter('vlan', version))
  })

  it('принимает свои пароль и имя сети, но не домашние', () => {
    const key = version === 'v6' ? 'wpa2Key' : 'passphrase'
    startQuest('vlan', version)
    expect(() => playUntil('table/open-bridge-vlan', { [key]: PLAN.wifiPassword })).toThrow()
    expect(now().move.target).toContain(`/field:${key}`)
    expect(() => playUntil('table/open-bridge-vlan', { [key]: 'gosti-2026', ssid: PLAN.ssid })).toThrow()
    expect(now().move.target).toContain('/field:ssid')
    playUntil('table/open-bridge-vlan', { ssid: 'Квартира 12, гости' })
    finishQuest()
    expect(guest()).toMatchObject({ problem: null, openWifi: false })
    expect(JSON.stringify(app().config)).toContain('gosti-2026')
  })
})

it.each([
  ['v6', 'wireless', 'security-profiles', 'sec-profile:1', 'security-profile'],
  ['v7', 'wifi', 'security', 'wifi-sec:1', 'wifi-security'],
] as const)('в %s открытый домашний профиль не засчитывается: иначе ученик переписал бы его гостевым паролем', (version, windowId, tab, id, dialog) => {
  startQuest('vlan', version)
  clickTarget(`menu:${windowId}`)
  clickTarget(`win:${windowId}/tab:${tab}`)
  openRow(`win:${windowId}/${tab}/row:${id}`)
  expect(now().move.target).toBe(`win:${windowId}/${tab}/btn:add`)
  clickTarget(now().move.target)
  expect(now().move.target).toBe(`dlg:${dialog}/field:name`)
})
