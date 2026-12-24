import { describe, expect, it } from 'vitest'
import { addItem, moveBefore, removeItem, updateItem } from '@/core/router/edit'
import { createInitialConfig } from '@/core/router/initial'
import { filterRule, stateAfter, stateBefore } from '@/core/router/presets'
import type { FilterRule, L2tpServer, PppSecret, RosVersion, RouterConfig, WireguardIface, WireguardPeer } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { runProbe } from '../evaluate'
import { vpnCamera } from './vpn-camera'

type Change = (config: RouterConfig) => RouterConfig
const probe = (version: RosVersion, change: Change = (config) => config) => runProbe('vpn-camera', change(stateAfter('vpn', version)), version)
const ruleId = (config: RouterConfig, match: Partial<FilterRule>) => config.filter.find((rule) => Object.entries(match).every(([key, value]) => rule[key as keyof FilterRule] === value))!.id
const patchRule = (match: Partial<FilterRule>, patch: Partial<FilterRule>): Change => (config) => updateItem(config, 'filter', ruleId(config, match), patch)
const peer = (patch: Partial<WireguardPeer>): Change => (config) => updateItem(config, 'wireguardPeers', 'peer:1', patch)
const server = (patch: Partial<L2tpServer>): Change => (config) => ({ ...config, l2tpServer: { ...config.l2tpServer, ...patch } })
const secret = (patch: Partial<PppSecret>): Change => (config) => updateItem(config, 'pppSecrets', 'ppp-secret:1', patch)
const vpnAddress = (config: RouterConfig) => config.addresses.find((item) => item.address === PLAN.vpnAddress)!.id

describe.each(['v6', 'v7'] as const)('камера через VPN в %s', (version) => {
  it('появляется на схеме, только когда взялись за VPN', () => {
    expect(vpnCamera.applies(createInitialConfig(), version)).toBe(false)
    expect(vpnCamera.applies(stateBefore('vpn', version), version)).toBe(false)
    expect(vpnCamera.applies(stateAfter('vpn', version), version)).toBe(true)
  })

  it('пакет проходит туда и обратно, и путь связный', () => {
    const { ok, hops, summary } = probe(version)
    expect(ok).toBe(true)
    expect(hops.map((hop) => hop.node)).toEqual(['internet', 'router', 'camera', 'router', 'internet'])
    expect(summary).toContain(PLAN.cameraAddress)
  })

  it('работает и без проброса порта', () => {
    expect(probe(version, (config) => ({ ...config, nat: config.nat.filter((rule) => rule.action !== 'dst-nat') })).ok).toBe(true)
  })

  it('запрет в forward выше остальных останавливает пакет уже внутри', () => {
    const result = probe(version, (config) => {
      const drop = filterRule(config, { chain: 'forward', srcAddress: PLAN.vpnNetwork, action: 'drop' })
      return moveBefore(addItem(config, 'filter', drop), 'filter', drop.id, config.filter[0]!.id)
    })
    expect(result).toMatchObject({ ok: false, stoppedAt: 'router', fix: expect.stringContaining('forward') })
    expect(result.summary).toContain('Туннель поднялся')
  })
})

describe('WireGuard: что сломалось', () => {
  it.each<[string, Change, RegExp]>([
    ['туннель выключен', (config) => updateItem(config, 'ifaces', 'wireguard:1', { disabled: true }), /галочку/],
    ['порт у роутера другой, чем в правиле', (config) => updateItem(config, 'ifaces', 'wireguard:1', { listenPort: '51820' } as Partial<WireguardIface>), /51820/],
    ['правило для tcp', patchRule({ dstPort: PLAN.wireguardPort }, { protocol: 'tcp' }), /6 \(tcp\), а нужен 17 \(udp\)/],
    ['правило ниже запрета', (config) => moveBefore(config, 'filter', ruleId(config, { dstPort: PLAN.wireguardPort }), null), /срабатывает раньше/],
    ['правила нет', (config) => removeItem(config, 'filter', ruleId(config, { dstPort: PLAN.wireguardPort })), /«\+».*udp.*13231/],
    ['записи Марины нет', (config) => removeItem(config, 'wireguardPeers', 'peer:1'), /Peers > «\+»/],
    ['запись выключена', peer({ disabled: true }), /выключена/],
    ['вписан ключ самого роутера', peer({ publicKey: PLAN.routerPublicKey }), /ключ самого роутера/],
    ['чужой адрес в Allowed Address', peer({ allowedAddress: ['10.8.0.9/32'] }), /10[.]8[.]0[.]2\/32/],
    ['нет адреса на туннеле', (config) => removeItem(config, 'addresses', vpnAddress(config)), /IP > Addresses.*wireguard1/],
    ['адрес без маски', (config) => updateItem(config, 'addresses', vpnAddress(config), { address: '10.8.0.1/32', network: '10.8.0.1' }), /маску/],
  ])('%s', (_name, change, fix) => {
    expect(probe('v7', change)).toMatchObject({ ok: false, stoppedAt: 'router', fix: expect.stringMatching(fix) })
  })
})

describe('L2TP/IPsec: что сломалось', () => {
  it.each<[string, Change, RegExp]>([
    ['сервер выключен', server({ enabled: false }), /Enabled/],
    ['IPsec не включён', server({ useIpsec: 'no' }), /required/],
    ['IPsec необязателен', server({ useIpsec: 'yes' }), /required/],
    ['нет общего ключа', server({ ipsecSecret: '' }), /IPsec Secret/],
    ['нет mschap2', server({ authentication: ['pap'] }), /mschap2/],
    ['закрыт порт 4500', patchRule({ dstPort: '500,4500' }, { dstPort: '500' }), /500,4500/],
    ['закрыт ESP', (config) => removeItem(config, 'filter', ruleId(config, { protocol: 'ipsec-esp' })), /ipsec-esp/],
    ['1701 только для открытых пакетов', patchRule({ dstPort: '1701' }, { ipsecPolicy: 'in none' }), /IPsec Policy/],
    ['логин для другой службы', secret({ service: 'pptp' }), /pptp/],
    ['логин выключен', secret({ disabled: true }), /выключен/],
    ['нет адресов', secret({ remoteAddress: '' }), /Remote Address/],
  ])('%s', (_name, change, fix) => {
    expect(probe('v6', change)).toMatchObject({ ok: false, stoppedAt: 'router', fix: expect.stringMatching(fix) })
  })

  it('адрес из офисной сети: запрос доходит, ответ теряется', () => {
    expect(probe('v6', secret({ remoteAddress: '192.168.88.200' }))).toMatchObject({ ok: false, stoppedAt: 'camera' })
  })
})
