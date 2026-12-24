import { PLAN } from '@/shared/net/plan'
import { addItem, moveBefore, nextId } from '../edit'
import { filterRule, type RouterStep } from '../presets'
import type { FilterRule, RouterConfig } from '../types'

const WIREGUARD = 'wireguard:1'

/** Разрешения для VPN встают над запретом «drop all from WAN to router», по порядку. */
function openDoors(config: RouterConfig, doors: Partial<FilterRule>[]): RouterConfig {
  const drop = config.filter.find((rule) => rule.chain === 'input' && rule.action === 'drop' && rule.inIfaceId === 'ether1')
  return doors.reduce((next, door) => {
    const rule = filterRule(next, { chain: 'input', inIfaceId: 'ether1', action: 'accept', ...door })
    return moveBefore(addItem(next, 'filter', rule), 'filter', rule.id, drop?.id ?? null)
  }, config)
}

/** Квест 9: WireGuard в v7, L2TP/IPsec в v6 и разрешения в Firewall. */
export const vpnStep: RouterStep = (config, version) => {
  if (version === 'v7') {
    let next = addItem(config, 'ifaces', { id: WIREGUARD, kind: 'wireguard', name: PLAN.wireguardName, mac: '', mtu: 1420, listenPort: PLAN.wireguardPort, privateKey: '', publicKey: PLAN.routerPublicKey, disabled: false, comment: '' })
    next = addItem(next, 'addresses', { id: nextId(next, 'addresses', 'address'), address: PLAN.vpnAddress, network: '10.8.0.0', ifaceId: WIREGUARD, disabled: false, comment: '' })
    next = addItem(next, 'wireguardPeers', { id: nextId(next, 'wireguardPeers', 'peer'), name: 'peer1', ifaceId: WIREGUARD, publicKey: PLAN.workerPublicKey, allowedAddress: [`${PLAN.vpnClient}/32`], endpoint: '', endpointPort: '', keepalive: '', disabled: false, comment: '' })
    return openDoors(next, [{ protocol: 'udp', dstPort: PLAN.wireguardPort }])
  }
  const next = addItem(config, 'pppSecrets', { id: nextId(config, 'pppSecrets', 'ppp-secret'), name: PLAN.vpnUser, password: PLAN.vpnPassword, service: 'l2tp', profile: 'default-encryption', localAddress: PLAN.vpnGateway, remoteAddress: PLAN.vpnClient, disabled: false, comment: '' })
  return openDoors({ ...next, l2tpServer: { enabled: true, defaultProfile: 'default-encryption', authentication: ['mschap2'], useIpsec: 'required', ipsecSecret: PLAN.ipsecSecret } }, [
    { protocol: 'udp', dstPort: '500,4500' },
    { protocol: 'ipsec-esp' },
    { protocol: 'udp', dstPort: '1701', ipsecPolicy: 'in ipsec' },
  ])
}
