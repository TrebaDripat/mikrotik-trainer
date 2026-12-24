import { beforeEach, describe, expect, it } from 'vitest'
import { addItem, ifaceName, removeItem, updateItem } from '@/core/router/edit'
import { stateAfter } from '@/core/router/presets'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { useApp } from '@/store'
import { clickTarget, currentCtx, currentSnapshot, openDialog, openRow, setField, startQuest } from '../engine/actions'
import { finishQuest, nextMove, playQuest, runMove } from '../engine/driver'
import { questDef, windowDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

const versions: RosVersion[] = ['v6', 'v7']
const app = () => useApp.getState()
const click = (...targets: string[]) => targets.forEach(clickTarget)
const rows = (windowId: string, tabId: string) => windowDef(windowId).tabs.find((tab) => tab.id === tabId)?.list?.rows(currentCtx()) ?? []
const row = (windowId: string, tabId: string, id: string) => rows(windowId, tabId).find((item) => item.id === id)

/** Квест идёт, а роутер уже в таком состоянии: какой этап и что говорит тренер. */
function coachAt(config: RouterConfig, version: RosVersion = 'v6') {
  startQuest('base', version)
  app().loadConfig(config)
  const { stage, mistake } = questProgress(questDef('base', version), currentSnapshot())
  return { stage: stage.id, mistake }
}

/** Ведём ученика за руку, пока не дойдём до нужного шага. */
function playUntil(stepTitle: string, version: RosVersion = 'v6') {
  startQuest('base', version)
  for (let i = 0; i < 100; i++) {
    const s = currentSnapshot()
    const { step } = questProgress(questDef('base', version), s)
    if (step.title === stepTitle) return
    runMove(nextMove(step, s), step)
  }
  throw new Error(`не дошли до шага «${stepTitle}»`)
}

const done = (version: RosVersion) => stateAfter('base', version)

/** Настройки без внутренних id: после починки номера записей могут быть другими. */
function shape(config: RouterConfig) {
  const name = (id: string) => ifaceName(config, id)
  return {
    ifaces: config.ifaces.map((iface) => [iface.name, iface.disabled]),
    ports: config.bridgePorts.map((port) => [name(port.ifaceId), name(port.bridgeId), port.disabled]).sort(),
    addresses: config.addresses.map((item) => [item.address, item.network, name(item.ifaceId), item.disabled]),
    clients: config.dhcpClients.map(({ id: _id, ifaceId, ...client }) => ({ ...client, on: name(ifaceId) })),
    dns: config.dns,
  }
}

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe.each(versions)('квест 1 в %s', (version) => {
  it('мышкой получается ровно эталонный роутер', () => {
    const log = playQuest('base', version)
    expect(app().config).toEqual(done(version))
    expect(app().completed).toEqual({ [`base:${version}`]: true })
    // Первый порт разобран подробно, у остальных мост отдельным шагом не объясняем.
    expect(log.filter((title) => title === `Bridge: ${PLAN.bridgeName}`)).toHaveLength(1)
    expect(log.slice(-2)).toEqual(['Нажми OK', 'Найди строку 0.0.0.0/0'])
  })

  it('на шагах «посмотри» текст называет то, что стоит в списке', () => {
    app().setVersion(version)
    app().loadConfig(done(version))
    const text = (stageId: string) => {
      const step = questDef('base', version).stages.find((stage) => stage.id === stageId)!.steps[0]!
      return `${step.text} ${step.tip}`
    }
    const client = row('dhcp-client', 'client', 'dhcp-client:1')!
    expect(client.cells.status).toBe('bound')
    expect(text('bound')).toContain(client.cells.address!)
    const route = row('routes', 'routes', 'dynamic-route:default')!
    expect(route.cells.gateway).toBe(version === 'v6' ? '203.0.113.1 reachable ether1-wan' : '203.0.113.1')
    expect(text('route')).toContain(`Слева ${route.flags}:`)
    expect(text('route')).toContain(PLAN.ispGateway)
  })
})

describe('подсказки об ошибках', () => {
  it('адрес на ether2 вместо моста', () => {
    const wrong = updateItem(done('v6'), 'addresses', 'address:1', { ifaceId: 'ether2' })
    expect(coachAt(wrong)).toEqual({ stage: 'address', mistake: expect.stringContaining('Адрес висит на ether2, а нужен на bridge-lan') })
  })

  it('адрес без маски и адрес со старым Network', () => {
    expect(coachAt(updateItem(done('v6'), 'addresses', 'address:1', { address: '192.168.88.1/32' })).mistake).toContain('маска /32')
    expect(coachAt(updateItem(done('v6'), 'addresses', 'address:1', { network: '192.168.88.1' })).mistake).toContain('В поле Network осталась старая сеть')
  })

  it.each(versions)('DHCP Client не на том порту в %s', (version) => {
    const wrong = updateItem(done(version), 'dhcpClients', 'dhcp-client:1', { ifaceId: 'ether2' })
    expect(coachAt(wrong, version)).toEqual({ stage: 'wan', mistake: expect.stringContaining('просит адрес на ether2, а провайдер воткнут в ether1-wan') })
  })

  it('порт провайдера в мосту: подсказка на этапах портов и у DHCP Client, а строка клиента красная с причиной', () => {
    const wrong = addItem(done('v6'), 'bridgePorts', { ...done('v6').bridgePorts[0]!, id: 'port:9', ifaceId: 'ether1' })
    expect(coachAt(wrong)).toEqual({ stage: 'wan', mistake: expect.stringContaining('ether1-wan попал в мост') })
    expect(row('dhcp-client', 'client', 'dhcp-client:1')).toMatchObject({ invalid: true, comment: 'DHCP client can not run on slave interface!' })
    expect(coachAt(removeItem(wrong, 'bridgePorts', 'port:2'))).toEqual({ stage: 'port-ether3', mistake: expect.stringContaining('ether1-wan попал в мост') })
  })

  it('пока всё идёт как надо, тренер ни в чём не упрекает', () => {
    startQuest('base', 'v7')
    const seen = new Set<string>()
    for (let i = 0; i < 100 && app().activeQuest; i++) {
      const s = currentSnapshot()
      const { step, stage, mistake } = questProgress(questDef('base', 'v7'), s)
      seen.add(stage.id)
      expect(mistake).toBeNull()
      runMove(nextMove(step, s), step)
    }
    expect(app().activeQuest).toBeNull()
    expect(seen.size).toBe(questDef('base', 'v7').stages.length)
  })

  const secondBridge = (config: RouterConfig) => addItem(config, 'ifaces', { ...config.ifaces.find((iface) => iface.id === 'bridge:1')!, id: 'bridge:2', name: 'bridge2' })
  const broken: [string, (config: RouterConfig) => RouterConfig][] = [
    ['мост с чужим именем', (c) => updateItem(c, 'ifaces', 'bridge:1', { name: 'bridge1' })],
    ['мост выключен', (c) => updateItem(c, 'ifaces', 'bridge:1', { disabled: true })],
    ['мост удалён', (c) => removeItem(c, 'ifaces', 'bridge:1')],
    ['порт выключен', (c) => updateItem(c, 'bridgePorts', 'port:1', { disabled: true })],
    ['порты в разных мостах', (c) => updateItem(updateItem(secondBridge(c), 'bridgePorts', 'port:1', { bridgeId: 'bridge:2' }), 'bridgePorts', 'port:3', { bridgeId: 'bridge:2' })],
    ['порт провайдера в мосту', (c) => addItem(c, 'bridgePorts', { ...c.bridgePorts[0]!, id: 'port:9', ifaceId: 'ether1' })],
    ['порт провайдера вместо ether3', (c) => updateItem(c, 'bridgePorts', 'port:2', { ifaceId: 'ether1' })],
    ['адрес на ether2', (c) => updateItem(c, 'addresses', 'address:1', { ifaceId: 'ether2' })],
    ['адрес без маски', (c) => updateItem(c, 'addresses', 'address:1', { address: '192.168.88.1/32', network: '192.168.88.1' })],
    ['старый Network', (c) => updateItem(c, 'addresses', 'address:1', { network: '192.168.88.1' })],
    ['другой адрес', (c) => updateItem(c, 'addresses', 'address:1', { address: '192.168.8.1/24', network: '192.168.8.0' })],
    ['адрес выключен', (c) => updateItem(c, 'addresses', 'address:1', { disabled: true })],
    ['клиент на ether2', (c) => updateItem(c, 'dhcpClients', 'dhcp-client:1', { ifaceId: 'ether2' })],
    ['клиент выключен', (c) => updateItem(c, 'dhcpClients', 'dhcp-client:1', { disabled: true })],
    ['клиент без DNS и маршрута', (c) => updateItem(c, 'dhcpClients', 'dhcp-client:1', { usePeerDns: false, addDefaultRoute: 'no' })],
    ['порт провайдера выключен', (c) => updateItem(c, 'ifaces', 'ether1', { disabled: true })],
  ]
  it.each(broken)('%s: тренер говорит об этом, а «Показать» исправляет', (_name, spoil) => {
    for (const version of versions) {
      const spoiled = spoil(done(version))
      const { mistake } = coachAt(spoiled, version)
      if (spoiled.ifaces.some((iface) => iface.id === 'bridge:1')) expect(mistake).not.toBeNull()
      finishQuest()
      const expected = shape(done(version))
      if (spoiled.ifaces.some((iface) => iface.id === 'bridge:2')) expected.ifaces.push(['bridge2', false])
      expect(shape(app().config)).toEqual(expected)
    }
  })

  it('после Apply вместо OK плюс открывает новый порт, а не переписывает готовый', () => {
    playUntil('Interface: ether3')
    setField('dlg:bridge-port/field:ifaceId', 'ether3')
    click('dlg:bridge-port/btn:apply')
    const s = currentSnapshot()
    const { step, stage } = questProgress(questDef('base', 'v6'), s)
    expect(stage.id).toBe('port-ether4')
    expect(nextMove(step, s).target).toBe('win:bridge/ports/btn:add')
  })
})

describe('диалоги базовых окон', () => {
  const addAddress = (address: string, ifaceId = 'bridge:1') => {
    openDialog('address')
    setField('dlg:address/field:address', address)
    setField('dlg:address/field:ifaceId', ifaceId)
    click('dlg:address/btn:ok')
    return app().config.addresses.at(-1)
  }

  it('Network считается по маске, без маски роутер записывает /32', () => {
    app().loadConfig(removeItem(done('v6'), 'addresses', 'address:1'))
    expect(addAddress('192.168.88.1/24')).toMatchObject({ address: '192.168.88.1/24', network: '192.168.88.0' })
    expect(addAddress('10.1.2.3/22')).toMatchObject({ address: '10.1.2.3/22', network: '10.1.0.0' })
    expect(addAddress('192.168.88.1')).toMatchObject({ address: '192.168.88.1/32', network: '192.168.88.1' })
    addAddress('192.168.88.300/24')
    expect(app().message).toMatchObject({ kind: 'error' })
    expect(app().config.addresses).toHaveLength(3)
  })

  it('один порт два раза в мост не добавить', () => {
    app().loadConfig(done('v6'))
    openDialog('bridge-port')
    setField('dlg:bridge-port/field:ifaceId', 'ether2')
    click('dlg:bridge-port/btn:ok')
    expect(app().message?.text).toBe("Couldn't add New Bridge Port - device already added as bridge port (6)")
    expect(app().config.bridgePorts).toHaveLength(4)
  })

  it.each(versions)('физический порт не удаляется ни из списка, ни из диалога, а выключается спокойно (%s)', (version) => {
    app().setVersion(version)
    click('menu:interfaces', 'win:interfaces/interface/row:ether3', 'win:interfaces/interface/btn:remove')
    expect(app().message?.text).toContain('can not remove physical interface')
    click('msg/ok')
    openRow('win:interfaces/interface/row:ether3')
    // Кнопки Remove в этом диалоге в WinBox нет, и адрес её ничего не делает.
    click('dlg:ether/btn:remove')
    expect(app().message).toBeNull()
    click('dlg:ether/btn:disable')
    expect(app().config.ifaces.find((iface) => iface.id === 'ether3')).toMatchObject({ disabled: true })
  })

  it('удалённый мост оставляет порты на unknown, и новый мост их не подхватывает', () => {
    app().loadConfig(done('v7'))
    app().setVersion('v7')
    click('menu:bridge', 'win:bridge/bridge/row:bridge:1', 'win:bridge/bridge/btn:remove')
    const broken = () => rows('bridge', 'ports').map((port) => [port.cells.iface, port.cells.bridge, port.invalid])
    const unknown = ['ether2', 'ether3', 'ether4', 'ether5'].map((name) => [name, 'unknown', true])
    expect(broken()).toEqual(unknown)
    click('win:bridge/bridge/btn:add', 'dlg:bridge/btn:ok')
    expect(rows('bridge', 'bridge')).toHaveLength(1)
    expect(broken()).toEqual(unknown)
  })

  it.each(versions)('любая строка базовых окон открывается двойным щелчком, динамические заперты (%s)', (version) => {
    app().setVersion(version)
    app().loadConfig(stateAfter('vlan', version))
    // Диалоги Wi-Fi лежат в другой части, здесь проверяем только свои.
    const foreign = ['wlan', 'wifi-interface']
    for (const id of ['interfaces', 'bridge', 'addresses', 'dhcp-client', 'routes']) {
      for (const tab of windowDef(id).tabs) {
        for (const item of tab.list?.rows(currentCtx()) ?? []) {
          const goal = tab.list?.open?.(item.id, currentCtx())
          if (!goal || foreign.includes(goal.dialog)) continue
          useApp.setState({ windows: [], message: null })
          const before = app().config
          openDialog(goal.dialog, { itemId: goal.itemId })
          expect(app().windows, `${id}/${tab.id}/${item.id}`).toHaveLength(1)
          click(`dlg:${goal.dialog}/btn:ok`)
          expect(app().message, `${id}/${tab.id}/${item.id}`).toBeNull()
          expect(app().config, `${id}/${tab.id}/${item.id}`).toEqual(before)
        }
      }
    }
  })
})
