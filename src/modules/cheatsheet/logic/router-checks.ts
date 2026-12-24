import { ifaceById, ifaceName, parseVlanIds } from '@/core/router/edit'
import { ifaceFlags, type HostRuntime, type RuntimeRoute } from '@/core/router/runtime'
import type { NatRule, RosVersion, RouterConfig, VlanIface } from '@/core/router/types'
import { findNat, misses, runFilter, type Packet, type RuleField } from '@/core/sim/rules'
import { ipOf, liveAddresses, worldOf, type World } from '@/core/sim/world'
import { addressKind, inCidr, parseCidr } from '@/shared/net/ip'
import { HOSTS, HOST_IDS, PLAN } from '@/shared/net/plan'

/**
 * Пункты шпаргалки, проверенные на роутере тренажёра: в порядке ли то, на что просят посмотреть,
 * и что именно там видно. Чистые функции от настроек, ничего не меняют.
 */
export interface RouterAnswer {
  ok: boolean
  /** Коротко, значениями из окон WinBox. */
  text: string
}

const yes = (text: string): RouterAnswer => ({ ok: true, text })
const no = (text: string): RouterAnswer => ({ ok: false, text })

const flagsText = (flags: string) => (flags === '' ? 'флагов нет' : `${flags.length === 1 ? 'флаг' : 'флаги'} ${flags}`)

/** Адреса, которые дали самому роутеру руками. */
const ownAddresses = (world: World) => liveAddresses(world).filter((item) => !item.dynamic)

function defaultRoute({ runtime }: World): RuntimeRoute | undefined {
  const routes = runtime.routes.filter((route) => route.dstAddress === '0.0.0.0/0')
  return routes.find((route) => route.active) ?? routes[0]
}

/** Где роутер слышит ноутбук: на мосту, а без моста - прямо на порту. */
const lanIfaceId = ({ runtime }: World) => runtime.bridgePorts.find((port) => port.ifaceId === 'ether2' && !port.disabled)?.bridgeId ?? 'ether2'

const bridgeVlanIfaces = ({ config }: World): VlanIface[] =>
  config.ifaces.filter((iface): iface is VlanIface => iface.kind === 'vlan' && ifaceById(config, iface.parentId)?.kind === 'bridge')

// ---------- firewall ----------

/** Ноутбук открывает сайт. */
function toInternet({ runtime }: World): Packet {
  const { laptop } = runtime.hosts
  const src = laptop.address && addressKind(laptop.address) === 'private' ? laptop.address : PLAN.laptopAddress
  return { src, dst: PLAN.siteAddress, protocol: 'tcp', srcPort: 51514, dstPort: 443, inIfaceId: laptop.serviceIfaceId ?? '', outIfaceId: 'ether1', state: 'new', natState: [] }
}

/** Телефон снаружи стучится в порт, который назван в правиле проброса. */
function fromOutside({ runtime }: World, rule: NatRule): Packet {
  return {
    src: PLAN.outsideAddress,
    dst: runtime.wan?.address ?? PLAN.wanAddress,
    protocol: rule.protocol === 'udp' ? 'udp' : 'tcp',
    srcPort: 40312,
    dstPort: Number.parseInt(rule.dstPort) || 0,
    inIfaceId: 'ether1',
    outIfaceId: '',
    state: 'new',
    natState: [],
  }
}

/** Рабочее правило проброса: включено, подходит пакету, и ничто выше его не перехватывает. */
const liveForward = (world: World): NatRule | undefined => world.config.nat.find((rule) => rule.action === 'dst-nat' && findNat(world, 'dstnat', fromOutside(world, rule)) === rule)

const FIELD: Record<RuleField, string> = {
  chain: 'Chain',
  srcAddress: 'Src. Address',
  dstAddress: 'Dst. Address',
  protocol: 'Protocol',
  srcPort: 'Src. Port',
  dstPort: 'Dst. Port',
  inIfaceId: 'In. Interface',
  outIfaceId: 'Out. Interface',
  connectionState: 'Connection State',
  connectionNatState: 'Connection NAT State',
  ipsecPolicy: 'IPsec Policy',
}

/** Почему нужное правило NAT есть в списке, но не срабатывает. */
function whySilent(world: World, chain: 'srcnat' | 'dstnat', rules: NatRule[], packet: (rule: NatRule) => Packet): RouterAnswer {
  const rule = rules.find((item) => !item.disabled)
  if (!rule) return no('правило выключено, флаг X')
  const [field] = misses(rule, chain, packet(rule), world)
  return no(field ? `правило есть, но не подходит поле ${FIELD[field]}` : 'правило есть, но его перехватывает другое, выше')
}

function askFilter(world: World, packet: Packet): RouterAnswer {
  const { accepted, rule } = runFilter(world, 'forward', packet)
  if (!rule) return yes(world.config.filter.some((item) => !item.disabled) ? 'ни один drop его не ловит' : 'правил нет, проходит всё')
  const line = world.config.filter.indexOf(rule)
  return accepted ? yes(`пропускает строка # ${line}`) : no(`останавливает строка # ${line}: ${rule.action}`)
}

// ---------- VLAN ----------

/** Сидит ли порт устройства в том же VLAN, что и сам мост: иначе до роутера ему не дойти. */
function inBridgeVlan({ config, runtime }: World, host: HostRuntime): RouterAnswer {
  const name = ifaceName(config, host.portId ?? '')
  const port = runtime.bridgePorts.find((item) => item.ifaceId === host.portId && !item.disabled)
  const bridge = port && ifaceById(config, port.bridgeId)
  if (!port || bridge?.kind !== 'bridge') return no(`${name} не в мосту`)
  if (bridge.disabled || host.problem === 'port-disabled') return no(`${bridge.disabled ? bridge.name : name} выключен, флаг X`)
  if (!bridge.vlanFiltering) return yes('VLAN Filtering выключен, метки ни на что не влияют')
  if (host.problem === 'frames-rejected') return no(`${name}: Frame Types не пускает обычные устройства`)
  return host.vlan === bridge.pvid ? yes(`${name}: PVID ${port.pvid}, как у моста`) : no(`${name}: VLAN ${host.vlan}, а у моста ${bridge.pvid}`)
}

const CHECKS = {
  // Нет интернета
  'router-online': (world) => {
    const route = defaultRoute(world)
    if (route?.active) return yes(`выходит через ${route.gateway}`)
    return no(world.runtime.wan ? 'нет маршрута 0.0.0.0/0' : 'адреса от провайдера ещё нет')
  },
  'wan-link': ({ config, runtime }) => {
    const wan = ifaceById(config, 'ether1')
    if (!wan) return no('порта провайдера нет')
    const flags = ifaceFlags(config, runtime, wan)
    if (flags.includes('S')) return no(`${wan.name}, ${flagsText(flags)}: порт провайдера в мосту`)
    return { ok: flags === 'R', text: `${wan.name}, ${flagsText(flags)}` }
  },
  'wan-address': ({ config, runtime }) => {
    if (runtime.wan) return yes(`bound, ${runtime.wan.address}/${runtime.wan.prefix}`)
    const client = config.dhcpClients.find((item) => !item.disabled)
    if (client) return no(`${ifaceName(config, client.ifaceId)}, searching...`)
    return no(config.dhcpClients.length > 0 ? 'строка выключена, флаг X' : 'список пуст')
  },
  'default-route': (world) => {
    const route = defaultRoute(world)
    return route ? { ok: route.active, text: `0.0.0.0/0, ${flagsText(route.flags)}` } : no('строки 0.0.0.0/0 нет')
  },
  masquerade: (world) => {
    const rules = world.config.nat.filter((rule) => rule.action === 'masquerade' || rule.action === 'src-nat')
    if (rules.length === 0) return no('правила masquerade нет')
    const live = findNat(world, 'srcnat', toInternet(world))
    if (!live || !rules.includes(live)) return whySilent(world, 'srcnat', rules, () => toInternet(world))
    return yes(`${live.action}, srcnat, Out. Interface: ${ifaceName(world.config, live.outIfaceId) || 'любой'}`)
  },
  'dhcp-network': (world) => {
    const rows = world.config.dhcpNetworks.filter((row) => !row.disabled)
    const row = rows.find((item) => inCidr(world.runtime.hosts.laptop.address ?? '', item.address)) ?? rows[0]
    if (!row) return no('вкладка Networks пуста')
    if (row.gateway === '') return no('поле Gateway пустое')
    return ownAddresses(world).some((item) => ipOf(item.address) === row.gateway) ? yes(`Gateway ${row.gateway}, это сам роутер`) : no(`Gateway ${row.gateway}, а это не роутер`)
  },
  dns: ({ config, runtime }) => {
    if (!config.dns.allowRemoteRequests) return no('галочка Allow Remote Requests снята')
    const [server] = runtime.dnsServers
    return server ? yes(`галочка стоит, сервер ${server}`) : no('галочка стоит, но серверов нет')
  },
  'lan-to-wan': (world) => askFilter(world, toInternet(world)),

  // Проброс порта
  'camera-lease': ({ runtime }) => {
    const lease = runtime.leases.find((item) => item.mac === HOSTS.camera.mac)
    if (!lease) return no('камеры в списке нет')
    if (lease.dynamic) return no(`${lease.address}, флаг D: адрес временный`)
    return { ok: lease.status === 'bound', text: `${lease.address}, ${lease.status}` }
  },
  'white-address': ({ runtime }) => {
    if (!runtime.wan) return no('адреса от провайдера ещё нет')
    return addressKind(runtime.wan.address) === 'public' ? yes(`${runtime.wan.address}, белый`) : no(`${runtime.wan.address}, серый`)
  },
  'dst-nat': (world) => {
    const rules = world.config.nat.filter((rule) => rule.action === 'dst-nat')
    if (rules.length === 0) return no('правила dst-nat нет')
    const rule = liveForward(world)
    if (!rule) return whySilent(world, 'dstnat', rules, (item) => fromOutside(world, item))
    if (rule.toAddresses === '') return no('поле To Addresses пустое')
    if (!HOST_IDS.some((id) => world.runtime.hosts[id].address === rule.toAddresses)) return no(`ведёт на ${rule.toAddresses}, а там никого нет`)
    const inner = rule.toPorts || rule.dstPort
    return yes(`${rule.dstPort ? `порт ${rule.dstPort} ведёт` : 'все порты ведут'} на ${rule.toAddresses}${inner && `:${inner}`}`)
  },
  'forward-filter': (world) => {
    const rule = liveForward(world)
    if (!rule) return no('сначала нужно рабочее правило dst-nat')
    const packet = fromOutside(world, rule)
    const target = HOST_IDS.map((id) => world.runtime.hosts[id]).find((host) => host.address === rule.toAddresses)
    // Filter Rules стоит после dst-nat, поэтому видит уже внутренний адрес и внутренний порт.
    return askFilter(world, { ...packet, dst: rule.toAddresses, dstPort: Number.parseInt(rule.toPorts) || packet.dstPort, outIfaceId: target?.serviceIfaceId ?? '', natState: ['dstnat'] })
  },

  // Wi-Fi после VLAN Filtering
  'bridge-tagged': (world) => {
    const vlans = bridgeVlanIfaces(world)
    if (vlans.length === 0) return no('VLAN ещё не заведён')
    for (const vlan of vlans) {
      const rows = world.runtime.bridgeVlans.filter((row) => row.bridgeId === vlan.parentId && (parseVlanIds(row.vlanIds) ?? []).includes(vlan.vlanId))
      if (rows.length === 0) return no(`строки для VLAN ${vlan.vlanId} нет`)
      if (!rows.some((row) => row.currentTagged.includes(vlan.parentId))) return no(`VLAN ${vlan.vlanId}: ${ifaceName(world.config, vlan.parentId)} не вписан`)
    }
    return yes(`VLAN ${vlans.map((vlan) => vlan.vlanId).join(', ')}: ${ifaceName(world.config, vlans[0]!.parentId)} на месте`)
  },
  'main-wifi': (world) => (world.runtime.hosts.phone.portId === null ? no('основной Wi-Fi ещё не настроен') : inBridgeVlan(world, world.runtime.hosts.phone)),
  'guest-vlan': ({ config, runtime }) => {
    const { guest } = runtime.hosts
    if (guest.portId === null) return no('гостевого Wi-Fi ещё нет')
    const name = ifaceName(config, guest.portId)
    if (guest.problem === 'frames-rejected') return no(`${name}: Frame Types не пускает обычные устройства`)
    if (guest.problem === 'port-not-tagged') return no(`${name} шлёт метку, но не вписан в Tagged`)
    if (guest.vlan === null || ifaceById(config, guest.serviceIfaceId ?? '')?.kind === 'bridge') return no(`${name}: гости попали в общую сеть`)
    const known = config.ifaces.some((iface) => iface.kind === 'vlan' && iface.vlanId === guest.vlan)
    return known ? yes(`${name}: VLAN ${guest.vlan}`) : no(`${name}: VLAN ${guest.vlan}, а VLAN-интерфейса с таким номером нет`)
  },
  'vlan-address': (world) => {
    const [vlan] = bridgeVlanIfaces(world)
    if (!vlan) return no('VLAN-интерфейса ещё нет')
    if (vlan.disabled) return no(`${vlan.name} выключен, флаг X`)
    const own = ownAddresses(world).find((item) => item.ifaceId === vlan.id)
    return own ? yes(`${own.address} на ${vlan.name}`) : no(`на ${vlan.name} адреса нет`)
  },
  'vlan-dhcp': (world) => {
    const [vlan] = bridgeVlanIfaces(world)
    if (!vlan) return no('VLAN-интерфейса ещё нет')
    const server = world.config.dhcpServers.find((item) => item.ifaceId === vlan.id)
    if (!server) return no(`на ${vlan.name} сервера нет`)
    return server.disabled ? no(`${server.name} выключен, флаг X`) : yes(`${server.name} на ${vlan.name}`)
  },

  // Адрес 169.254.x.x
  'laptop-port': ({ config, runtime }) => {
    const port = ifaceById(config, 'ether2')
    if (!port) return no('порта ether2 нет')
    const flags = ifaceFlags(config, runtime, port)
    return { ok: flags === 'RS', text: `${port.name}, ${flagsText(flags)}${flags === 'R' ? ': порт не в мосту' : ''}` }
  },
  'port-in-bridge': ({ config, runtime }) => {
    const rows = runtime.bridgePorts.filter((port) => port.ifaceId === 'ether2')
    const name = ifaceName(config, 'ether2')
    const live = rows.find((port) => !port.disabled)
    if (live) return yes(`${name} в ${ifaceName(config, live.bridgeId)}`)
    return no(rows.length > 0 ? `строка ${name} выключена, флаг X` : `${name} в списке нет`)
  },
  'lan-dhcp': (world) => {
    const id = lanIfaceId(world)
    const name = ifaceName(world.config, id)
    const servers = world.config.dhcpServers
    const here = servers.find((server) => server.ifaceId === id && !server.disabled) ?? servers.find((server) => server.ifaceId === id)
    if (here) return here.disabled ? no(`${here.name} выключен, флаг X`) : yes(`${here.name} на ${name}`)
    const [other] = servers
    return no(other ? `${other.name} стоит на ${ifaceName(world.config, other.ifaceId)}, а не на ${name}` : 'список пуст')
  },
  'lan-address': (world) => {
    const id = lanIfaceId(world)
    const name = ifaceName(world.config, id)
    const own = ownAddresses(world)
    const here = own.find((item) => item.ifaceId === id)
    if (here && parseCidr(here.address)?.prefix === 32) return no(`${here.address}: маски нет, сети вокруг адреса тоже`)
    if (here) return yes(`${here.address} на ${name}`)
    if (own.length === 0) return no('своих адресов у роутера ещё нет')
    const other = own.find((item) => inCidr(ipOf(item.address), PLAN.lanNetwork))
    return no(other ? `${other.address} стоит на ${ifaceName(world.config, other.ifaceId)}, а не на ${name}` : `на ${name} адреса нет`)
  },
  pool: (world) => {
    const servers = world.config.dhcpServers
    const server = servers.find((item) => item.ifaceId === lanIfaceId(world) && !item.disabled) ?? servers[0]
    if (!server) return no('DHCP-сервер ещё не настроен')
    const pool = world.config.pools.find((item) => item.id === server.poolId)
    if (!pool) return no(`у ${server.name} пул не выбран`)
    return world.runtime.hosts.laptop.problem === 'pool-empty' ? no(`${pool.name}: свободных адресов нет`) : yes(`${pool.name}, ${pool.ranges}`)
  },
  'laptop-lease': ({ runtime }) => {
    const lease = runtime.leases.find((item) => item.mac === HOSTS.laptop.mac)
    return lease ? { ok: lease.status === 'bound', text: `${lease.address}, ${lease.status}` } : no('ноутбука в списке нет')
  },
  'laptop-vlan': (world) => inBridgeVlan(world, world.runtime.hosts.laptop),
} satisfies Record<string, (world: World) => RouterAnswer>

export type CheckId = keyof typeof CHECKS
export const CHECK_IDS = Object.keys(CHECKS) as CheckId[]

/** Что сейчас на роутере тренажёра. */
export const askRouter = (id: CheckId, config: RouterConfig, version: RosVersion): RouterAnswer => CHECKS[id](worldOf(config, version))
