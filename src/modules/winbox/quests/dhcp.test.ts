import { beforeEach, describe, expect, it } from 'vitest'
import { addItem, updateItem } from '@/core/router/edit'
import { stateAfter, stateBefore } from '@/core/router/presets'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { MAC, PLAN } from '@/shared/net/plan'
import { useApp } from '@/store'
import { clickTarget, currentCtx, currentSnapshot, openRow, openWindow, openWizard, setField, startQuest } from '../engine/actions'
import { nextMove, playQuest } from '../engine/driver'
import { dialogDef, questDef, windowDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

const app = () => useApp.getState()
const versions: RosVersion[] = ['v6', 'v7']

const draft = (key: string) => app().windows.find((w) => w.key === key)!.draft
const page = () => app().windows.find((w) => w.key === 'wizard:dhcp-setup')?.tab
const next = () => clickTarget('wiz:dhcp-setup/btn:next')
const fill = (key: string, value: string) => setField(`wiz:dhcp-setup/field:${key}`, value)

/** Нажать Next и вернуть текст ошибки, если мастер не пустил дальше. */
function refused(): string | undefined {
  const before = page()
  next()
  const text = app().message?.text
  if (text) expect(page()).toBe(before)
  clickTarget('msg/ok')
  return text
}

function load(version: RosVersion, config: RouterConfig) {
  app().setVersion(version)
  app().loadConfig(config)
}

const rows = (tab: string) => windowDef('dhcp-server').tabs.find((item) => item.id === tab)!.list!.rows(currentCtx())

const progress = () => {
  const s = currentSnapshot()
  const { id, version } = app().activeQuest!
  const now = questProgress(questDef(id, version), s)
  return { stage: now.stage.id, title: now.step.title, mistake: now.mistake, at: nextMove(now.step, s).target }
}

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe.each(versions)('квест DHCP в %s', (version) => {
  it('проходится от меню до закреплённого адреса камеры', () => {
    const log = playQuest('dhcp', version)
    expect(app().config).toEqual(stateAfter('dhcp', version))
    expect(app().completed).toEqual({ [`dhcp:${version}`]: true })
    expect(currentCtx().runtime.hosts.camera).toMatchObject({ address: PLAN.cameraAddress, source: 'static-lease' })
    expect(log[0]).toBe('Нажми DHCP Setup')
    expect(log.at(-1)).toBe('Проверь строку камеры')
  })

  it('мастер подсказывает ответы, как RouterOS', () => {
    load(version, stateBefore('dhcp', version))
    openWizard('dhcp-setup')
    // Первым стоит порт провайдера: нужный интерфейс ученик выбирает сам.
    expect(draft('wizard:dhcp-setup').iface).toBe('ether1')
    fill('iface', 'bridge:1')
    for (const key of ['network', 'gateway', 'pool', 'dns', 'lease']) {
      next()
      expect(page()).toBe(key)
    }
    expect(draft('wizard:dhcp-setup')).toEqual({
      iface: 'bridge:1',
      network: '192.168.88.0/24',
      gateway: '192.168.88.1',
      pool: '192.168.88.2-192.168.88.254',
      dns: PLAN.ispDns,
      lease: version === 'v6' ? '00:10:00' : '00:30:00',
    })
    next()
    expect(page()).toBe('done')
    expect(app().config).toMatchObject({
      dhcpServers: [{ name: 'dhcp1', ifaceId: 'bridge:1', poolId: 'pool:1' }],
      pools: [{ name: 'dhcp_pool0', ranges: '192.168.88.2-192.168.88.254' }],
      dhcpNetworks: [{ address: '192.168.88.0/24', gateway: '192.168.88.1', dnsServers: PLAN.ispDns }],
    })
  })
})

describe('мастер DHCP Setup', () => {
  beforeEach(() => {
    load('v6', stateBefore('dhcp', 'v6'))
    openWizard('dhcp-setup')
  })

  it('обходит адрес роутера, даже если он стоит посреди сети', () => {
    app().changeConfig((config) => updateItem(config, 'addresses', 'address:1', { address: '192.168.88.100/24' }))
    fill('iface', 'bridge:1')
    for (let i = 0; i < 3; i++) next()
    expect(draft('wizard:dhcp-setup').pool).toBe('192.168.88.1-192.168.88.99,192.168.88.101-192.168.88.254')
  })

  it('не запускается на порту внутри моста и там, где сервер уже есть', () => {
    fill('iface', 'ether2')
    expect(refused()).toBe('can not run on slave interface')
    app().loadConfig(stateAfter('dhcp', 'v6'))
    fill('iface', 'bridge:1')
    expect(refused()).toBe('server or relay with such interface already exists')
  })

  it('без адреса на интерфейсе предлагает 0.0.0.0/0 и дальше не пускает', () => {
    fill('iface', 'wlan1')
    next()
    expect(page()).toBe('network')
    expect(draft('wizard:dhcp-setup').network).toBe('0.0.0.0/0')
    expect(refused()).toBe('Error in DHCP Address Space - network address expected!')
    fill('network', '192.168.5.0/24')
    expect(refused()).toContain('DHCP Relay')
  })

  it('ругается на чепуху в полях и на пул из чужой сети', () => {
    fill('iface', 'bridge:1')
    next()
    fill('network', '192.168.88.1/24')
    expect(refused()).toBe('Error in DHCP Address Space - network address expected!')
    fill('network', '192.168.88.0/24')
    next()
    fill('gateway', 'router')
    expect(refused()).toBe('Error in Gateway for DHCP Network - ip address expected!')
    fill('gateway', '192.168.88.1')
    next()
    fill('pool', '192.168.88.100-')
    expect(refused()).toBe('Error in Addresses to Give Out - ip address expected!')
    fill('pool', '192.168.1.100-192.168.1.200')
    expect(refused()).toBe('invalid address pool')
    fill('pool', PLAN.lanPool)
    next()
    fill('dns', '8.8.8')
    expect(refused()).toBe('Error in DNS Servers - ip address expected!')
    fill('dns', '')
    next()
    fill('lease', 'долго')
    expect(refused()).toBe('Error in Lease Time - time expected!')
    fill('lease', '1d 00:00:00')
    next()
    expect(page()).toBe('done')
  })
})

describe('вкладка Leases', () => {
  const camera = 'win:dhcp-server/leases/row:dynamic-lease:camera'

  beforeEach(() => {
    const config = stateAfter('dhcp', 'v6')
    load('v6', { ...config, leases: [] })
    openWindow('dhcp-server', 'leases')
  })

  it('показывает временные аренды с флагом D', () => {
    expect(rows('leases').map(({ flags, cells }) => [flags, cells.address, cells.hostName, cells.server, cells.status])).toEqual([
      ['D', PLAN.laptopAddress, 'LAPTOP', 'dhcp1', 'bound'],
      ['D', '192.168.88.253', 'IPCAM', 'dhcp1', 'bound'],
    ])
  })

  it.each(['в окне аренды', 'над списком'])('Make Static %s закрепляет тот же адрес за тем же MAC', (place) => {
    if (place === 'над списком') {
      clickTarget(camera)
      clickTarget('win:dhcp-server/leases/btn:make-static')
    } else {
      openRow(camera)
      expect(dialogDef('dhcp-lease').locked?.('dynamic-lease:camera', currentCtx())).toBe(true)
      clickTarget('dlg:dhcp-lease/btn:make-static')
      expect(app().windows.map((w) => w.key)).toEqual(['window:dhcp-server'])
    }
    expect(app().config.leases).toEqual([{ id: 'lease:1', address: '192.168.88.253', mac: MAC.camera, serverId: 'dhcp:1', disabled: false, comment: '' }])
    expect(rows('leases')[0]).toMatchObject({ id: 'lease:1', flags: '', cells: { hostName: 'IPCAM', status: 'bound' } })
    expect(dialogDef('dhcp-lease').locked?.('lease:1', currentCtx())).toBe(false)
  })

  it('на постоянной записи Make Static ничего не меняет', () => {
    app().loadConfig(stateAfter('dhcp', 'v6'))
    const before = app().config
    clickTarget('win:dhcp-server/leases/row:lease:1')
    clickTarget('win:dhcp-server/leases/btn:make-static')
    expect(app().config).toBe(before)
    expect(dialogDef('dhcp-lease').buttons?.[0]?.enabled?.(currentCtx(), {}, 'lease:1')).toBe(false)
  })

  it('выключенное устройство ждёт со статусом waiting, а второй раз тот же адрес не закрепить', () => {
    app().loadConfig(updateItem(stateAfter('dhcp', 'v6'), 'ifaces', 'ether3', { disabled: true }))
    expect(rows('leases')[0]).toMatchObject({ id: 'lease:1', cells: { status: 'waiting', activeAddress: '', hostName: '' } })
    clickTarget('win:dhcp-server/leases/btn:add')
    setField('dlg:dhcp-lease/field:address', PLAN.cameraAddress)
    setField('dlg:dhcp-lease/field:mac', MAC.phone)
    clickTarget('dlg:dhcp-lease/btn:ok')
    expect(app().message?.text).toBe("Couldn't add New DHCP Lease - already have static lease with this IP address (6)")
    expect(app().config.leases).toHaveLength(1)
  })
})

describe('вкладка DHCP', () => {
  it.each([
    ['на порту внутри моста', 'ether2', 'DHCP server can not run on slave interface!'],
    ['без адреса на интерфейсе', 'wlan1', ''],
  ])('сервер %s красный', (_name, ifaceId, comment) => {
    load('v6', updateItem(stateAfter('dhcp', 'v6'), 'dhcpServers', 'dhcp:1', { ifaceId }))
    expect(rows('dhcp')[0]).toMatchObject({ flags: 'I', invalid: true, comment })
  })

  it('рабочий сервер обычный, выключенный серый, а не красный', () => {
    load('v6', stateAfter('dhcp', 'v6'))
    expect(rows('dhcp')[0]).toMatchObject({ flags: '', invalid: false, cells: { iface: 'bridge-lan', pool: 'dhcp_pool0', leaseTime: '00:10:00' } })
    app().changeConfig((config) => updateItem(config, 'dhcpServers', 'dhcp:1', { disabled: true, ifaceId: 'ether2' }))
    expect(rows('dhcp')[0]).toMatchObject({ flags: 'X', invalid: false, comment: '' })
  })
})

describe('квест DHCP объясняет ошибки', () => {
  const done = stateAfter('dhcp', 'v6')
  beforeEach(() => startQuest('dhcp', 'v6'))

  it.each<[string, (config: RouterConfig) => RouterConfig, RegExp]>([
    ['сервер не на мосту', (c) => updateItem(c, 'dhcpServers', 'dhcp:1', { ifaceId: 'ether1' }), /ether1-wan.*bridge-lan/],
    ['сервер выключен', (c) => updateItem(c, 'dhcpServers', 'dhcp:1', { disabled: true }), /выключен/],
    ['чужая сеть', (c) => updateItem(c, 'dhcpNetworks', 'dhcp-net:1', { address: '203.0.113.0/24' }), /нет сети 192[.]168[.]88[.]0/],
    ['перепутан шлюз', (c) => updateItem(c, 'dhcpNetworks', 'dhcp-net:1', { gateway: '192.168.88.2' }), /Gateway.*192[.]168[.]88[.]2/],
    ['не тот DNS', (c) => updateItem(c, 'dhcpNetworks', 'dhcp-net:1', { dnsServers: '' }), /DNS Servers/],
    ['другой пул', (c) => updateItem(c, 'pools', 'pool:1', { ranges: '192.168.88.2-192.168.88.254' }), /IP > Pool/],
  ])('%s', (_name, spoil, text) => {
    app().loadConfig(spoil(done))
    expect(progress()).toMatchObject({ stage: 'setup', mistake: expect.stringMatching(text) })
  })

  it('закреплён ноутбук вместо камеры, потом камере дали чужой адрес', () => {
    const laptop = { id: 'lease:1', address: PLAN.laptopAddress, mac: MAC.laptop, serverId: 'dhcp:1', disabled: false, comment: '' }
    app().loadConfig({ ...done, leases: [laptop] })
    // Экран «Кто получил адрес» ученик уже прочитал.
    for (const step of ['leases/laptop', 'leases/camera']) app().confirmStep(step)
    expect(progress()).toMatchObject({ stage: 'static', mistake: expect.stringContaining('IPCAM') })

    app().changeConfig((config) => addItem(config, 'leases', { ...laptop, id: 'lease:2', mac: MAC.camera, address: '192.168.88.253' }))
    expect(progress()).toMatchObject({ stage: 'address', mistake: null })
    openWindow('dhcp-server', 'leases')
    expect(progress().at).toBe('win:dhcp-server/leases/row:lease:2')
    openRow('win:dhcp-server/leases/row:lease:2')
    expect(progress().at).toBe('dlg:dhcp-lease/field:address')

    app().changeConfig((config) => updateItem(config, 'leases', 'lease:2', { address: '192.168.1.50' }))
    expect(progress().mistake).toContain('чужая сеть')
  })

  it('с неверным ответом мастер дальше не идёт, а закрытый мастер возвращает к кнопке', () => {
    for (const target of ['menu:ip', 'menu:ip.dhcp-server', 'win:dhcp-server/dhcp/btn:dhcp-setup']) clickTarget(target)
    next()
    expect(page()).toBe('iface')
    expect(app().nudge?.text).toContain('bridge-lan')
    clickTarget('wiz:dhcp-setup/btn:cancel')
    expect(progress().at).toBe('win:dhcp-server/dhcp/btn:dhcp-setup')
  })
})
