import { beforeEach, describe, expect, it } from 'vitest'
import { addItem, moveBefore, updateItem } from '@/core/router/edit'
import { filterRule, stateAfter, stateBefore } from '@/core/router/presets'
import type { FilterRule, L2tpServer, PppSecret, RosVersion, RouterConfig, WireguardIface, WireguardPeer } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { useApp } from '@/store'
import { clickTarget, currentCtx, currentSnapshot, openRow, openWindow, setField, startQuest } from '../engine/actions'
import { finishQuest, playQuest } from '../engine/driver'
import { questDef, windowDef } from '../engine/lookup'
import { questProgress } from '../engine/progress'

const app = () => useApp.getState()
const progress = (version: RosVersion) => {
  const { stage, step, mistake } = questProgress(questDef('vpn', version), currentSnapshot())
  return { stage: stage.id, title: step.title, mistake }
}
const rows = (window: string, tab: string) => windowDef(window).tabs.find((item) => item.id === tab)!.list!.rows(currentCtx())

/** Роутер в середине квеста: готово всё, кроме того, что портит change. */
const at = (version: RosVersion, change: (config: RouterConfig) => RouterConfig) => {
  startQuest('vpn', version)
  app().changeConfig(() => change(stateAfter('vpn', version)))
}
const ruleOn = (config: RouterConfig, protocol: string, port = '') => config.filter.find((rule) => rule.chain === 'input' && rule.protocol === protocol && rule.dstPort === port)!.id

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe.each(['v6', 'v7'] as const)('квест «VPN» в %s', (version) => {
  it('проходится до конца и приводит к эталону', () => {
    playQuest('vpn', version)
    expect(app().config).toEqual(stateAfter('vpn', version))
    expect(app().completed).toEqual({ [`vpn:${version}`]: true })
  })

  it('пока ничего не сделано, замечаний нет', () => {
    startQuest('vpn', version)
    expect(progress(version).mistake).toBeNull()
  })

  it('правило ниже запрета — ошибка, а выключенный запрет — тоже', () => {
    at(version, (config) => moveBefore(config, 'filter', ruleOn(config, 'udp', version === 'v7' ? PLAN.wireguardPort : '500,4500'), null))
    expect(progress(version)).toMatchObject({ stage: 'order', mistake: expect.stringContaining('срабатывает первым') })
    const drop = stateBefore('vpn', version).filter.find((rule) => rule.chain === 'input' && rule.inIfaceId === 'ether1')!.id
    app().changeConfig((config) => updateItem(config, 'filter', drop, { disabled: true }))
    expect(progress(version).mistake).toContain('Undo')
  })
})

describe('v7: ошибки WireGuard', () => {
  it.each<[string, Partial<WireguardIface>, RegExp]>([
    ['другой порт', { listenPort: '51820' }, /51820.*13231/],
    ['вписан Private Key', { privateKey: PLAN.workerPublicKey }, /Private Key/],
    ['выключен', { disabled: true }, /выключена/],
  ])('туннель: %s', (_name, patch, text) => {
    at('v7', (config) => updateItem(config, 'ifaces', 'wireguard:1', patch))
    expect(progress('v7')).toMatchObject({ stage: 'tunnel', mistake: expect.stringMatching(text) })
  })

  it.each<[string, Partial<WireguardPeer>, RegExp]>([
    ['Allowed Address 0.0.0.0/0', { allowedAddress: ['0.0.0.0/0'] }, /весь интернет.*10[.]8[.]0[.]2\/32/],
    ['вся сеть вместо адреса', { allowedAddress: ['10.8.0.0/24'] }, /шире/],
    ['адрес роутера', { allowedAddress: ['10.8.0.1/32'] }, /адрес Марины/],
    ['ключ роутера', { publicKey: PLAN.routerPublicKey }, /ключ самого роутера/],
  ])('Peers: %s', (_name, patch, text) => {
    at('v7', (config) => updateItem(config, 'wireguardPeers', 'peer:1', patch))
    expect(progress('v7')).toMatchObject({ stage: 'peer', mistake: expect.stringMatching(text) })
  })

  it.each<[string, Partial<FilterRule>, RegExp]>([
    ['tcp вместо udp', { protocol: 'tcp' }, /tcp.*udp/],
    ['forward вместо input', { chain: 'forward' }, /Chain: input/],
    ['порт камеры', { dstPort: '80' }, /13231/],
    ['домашний адрес в Src. Address', { srcAddress: PLAN.outsideAddress }, /Очисти/],
  ])('Firewall: %s', (_name, patch, text) => {
    at('v7', (config) => updateItem(config, 'filter', ruleOn(config, 'udp', PLAN.wireguardPort), patch))
    expect(progress('v7')).toMatchObject({ stage: 'door-wireguard', mistake: expect.stringMatching(text) })
  })

  it('после исправления квест проходится дальше', () => {
    at('v7', (config) => updateItem(config, 'wireguardPeers', 'peer:1', { allowedAddress: ['0.0.0.0/0'] }))
    finishQuest()
    expect(app().config).toEqual(stateAfter('vpn', 'v7'))
  })

  it('Last Handshake идёт, только когда туннель поднялся', () => {
    app().setVersion('v7')
    app().loadConfig(stateAfter('vpn', 'v7'))
    expect(rows('wireguard', 'peers')[0]?.cells.handshake).toBe('00:00:27')
    app().changeConfig((config) => updateItem(config, 'filter', ruleOn(config, 'udp', PLAN.wireguardPort), { disabled: true }))
    expect(rows('wireguard', 'peers')[0]?.cells.handshake).toBe('00:00:00')
  })

  it('открытый и снова сохранённый туннель не меняется', () => {
    app().setVersion('v7')
    app().loadConfig(stateAfter('vpn', 'v7'))
    openWindow('wireguard')
    openRow('win:wireguard/wireguard/row:wireguard:1')
    clickTarget('dlg:wireguard/btn:ok')
    expect(app().config).toEqual(stateAfter('vpn', 'v7'))
  })
})

describe('v6: ошибки L2TP/IPsec', () => {
  it.each<[string, Partial<PppSecret>, RegExp]>([
    ['Service any', { service: 'any' }, /l2tp/],
    ['адреса перепутаны', { localAddress: PLAN.vpnClient, remoteAddress: PLAN.vpnGateway }, /местами/],
    ['адрес из офиса', { remoteAddress: '192.168.88.60' }, /офисной сети/],
    ['короткий пароль', { password: '123' }, /подбирать/],
  ])('Secrets: %s', (_name, patch, text) => {
    at('v6', (config) => updateItem(config, 'pppSecrets', 'ppp-secret:1', patch))
    expect(progress('v6')).toMatchObject({ stage: 'secret', mistake: expect.stringMatching(text) })
  })

  it.each<[string, Partial<L2tpServer>, RegExp]>([
    ['Use IPsec yes', { useIpsec: 'yes' }, /можно и без шифрования.*required/],
    ['Use IPsec no', { useIpsec: 'no' }, /открытым/],
    ['лишний pap', { authentication: ['mschap2', 'pap'] }, /mschap2/],
    ['пустой ключ', { ipsecSecret: '' }, /IPsec Secret/],
    ['не включён', { enabled: false }, /Enabled/],
  ])('L2TP Server: %s', (_name, patch, text) => {
    at('v6', (config) => ({ ...config, l2tpServer: { ...config.l2tpServer, ...patch } }))
    expect(progress('v6')).toMatchObject({ stage: 'server', mistake: expect.stringMatching(text) })
  })

  it('порт 1701 без IPsec Policy — ошибка', () => {
    at('v6', (config) => updateItem(config, 'filter', ruleOn(config, 'udp', '1701'), { ipsecPolicy: undefined }))
    expect(progress('v6')).toMatchObject({ stage: 'door-l2tp', mistake: expect.stringContaining('IPsec Policy') })
  })

  it('готовые правила соседних этапов ошибкой не считаются', () => {
    startQuest('vpn', 'v6')
    const done = stateAfter('vpn', 'v6')
    app().changeConfig((config) => addItem({ ...config, pppSecrets: done.pppSecrets, l2tpServer: done.l2tpServer }, 'filter', filterRule(config, { chain: 'input', protocol: 'udp', dstPort: '500,4500', inIfaceId: 'ether1' })))
    expect(progress('v6')).toMatchObject({ stage: 'door-esp', mistake: null })
  })

  it('Active Connections показывает того, кто вошёл', () => {
    app().loadConfig(stateAfter('vpn', 'v6'))
    expect(rows('ppp', 'active')[0]?.cells).toMatchObject({ name: 'marina', address: PLAN.vpnClient })
    app().changeConfig((config) => ({ ...config, l2tpServer: { ...config.l2tpServer, enabled: false } }))
    expect(rows('ppp', 'active')).toEqual([])
  })
})

describe('правило с IPsec Policy', () => {
  it('открытое и снова очищенное поле в правило не попадает', () => {
    openWindow('firewall', 'filter')
    clickTarget('win:firewall/filter/btn:add')
    setField('dlg:filter-rule/field:ipsecPolicy', 'in ipsec')
    setField('dlg:filter-rule/field:ipsecPolicy', '')
    clickTarget('dlg:filter-rule/btn:ok')
    expect(app().config.filter.at(-1)?.ipsecPolicy).toBeUndefined()
  })
})
