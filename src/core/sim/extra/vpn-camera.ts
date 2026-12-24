import { ifaceName } from '@/core/router/edit'
import type { L2tpServer, WireguardIface, WireguardPeer } from '@/core/router/types'
import { inCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { whyNotFired } from '../explain'
import { addressTrouble, gatewayTrouble, type Trouble } from '../hosts'
import { answerLost, answerTo, blockedBy, step, WAN, wanTrouble, wayOut, type Leg } from '../path'
import { applyDstNat, applySrcNat, portHit, runFilter, type AnyRule, type Packet } from '../rules'
import type { ProbeHop } from '../types'
import { findRoute, routerIpOn, type World } from '../world'
import type { ExtraProbe } from './types'

const FILTER = 'IP > Firewall > Filter Rules'
const atRouter = (note: string, summary: string, fix: string): Trouble => ({ node: 'router', note, summary, fix })

// ---------- дверь: пускает ли роутер к своей службе VPN ----------

interface Knock {
  protocol: 'udp' | 'ipsec-esp'
  dstPort: number
  ipsec?: boolean
}

/** Запрещает ли Firewall этот стук снаружи. advice - какое правило создать, если подходящего нет совсем. */
function closedDoor(world: World, { protocol, dstPort, ipsec }: Knock, advice: string): Trouble | null {
  const { config } = world
  const what = protocol === 'udp' ? `udp на порт ${dstPort}` : 'ipsec-esp'
  const knock: Packet = { src: PLAN.outsideAddress, dst: PLAN.wanAddress, protocol, srcPort: protocol === 'udp' ? 51820 : 0, dstPort, ipsec, inIfaceId: WAN, outIfaceId: '', state: 'new', natState: [] }
  const { packet, rule } = applyDstNat(world, knock, PLAN.wanAddress)
  if (rule && (packet.dst !== knock.dst || packet.dstPort !== knock.dstPort)) {
    const number = config.nat.indexOf(rule)
    return atRouter(`Правило NAT #${number} увело пакет в сторону.`, `Пакет ${what} предназначен самому роутеру, но правило NAT #${number} отдало его на ${packet.dst}:${packet.dstPort}.`, `IP > Firewall > NAT, правило #${number}: сузь его до нужного порта в Dst. Port.`)
  }
  const gate = runFilter(world, 'input', knock)
  if (gate.accepted || !gate.rule) return null
  const meant = (item: AnyRule) => item.action === 'accept' && (protocol === 'udp' ? item.dstPort !== '' && portHit(item.dstPort, dstPort) === true : item.protocol === protocol)
  const fix = whyNotFired(world, { list: 'Filter Rules', chain: 'input', packet: knock, winner: gate.rule, meant }) ?? `${FILTER} > «+»: input, ${advice}, In. Interface ${ifaceName(config, WAN)}, accept. Поставь выше #${config.filter.indexOf(gate.rule)}.`
  return blockedBy(world, gate.rule, `Ноутбук Марины стучится в VPN, но Firewall не пустил ${what}`, fix)
}

// ---------- WireGuard ----------

const isWireguard = (iface: { kind: string }): iface is WireguardIface => iface.kind === 'wireguard'

/** Интерфейс и запись, по которым роутер узнаёт ноутбук Марины. */
function findPeer({ config }: World): { iface: WireguardIface; peer: WireguardPeer } | Trouble {
  const tunnels = config.ifaces.filter(isWireguard)
  const own = config.wireguardPeers.filter((item) => item.publicKey === PLAN.workerPublicKey)
  const peer = own.find((item) => !item.disabled && tunnels.some((iface) => iface.id === item.ifaceId && !iface.disabled))
  const live = tunnels.find((iface) => iface.id === peer?.ifaceId)
  if (peer && live) return { iface: live, peer }

  const [first] = tunnels
  if (!first) return atRouter('Туннеля WireGuard на роутере нет.', 'Ноутбук Марины звонит, а трубку снять некому: интерфейса WireGuard на роутере нет.', `WireGuard > «+»: Name ${PLAN.wireguardName}, Listen Port ${PLAN.wireguardPort}.`)
  if (tunnels.every((iface) => iface.disabled)) return atRouter(`${first.name} выключен.`, `Интерфейс ${first.name} выключен, и порт ${first.listenPort} никто не слушает.`, `WireGuard: выдели ${first.name} и нажми синюю галочку.`)
  const strange = (fix: string) => atRouter('Роутер не узнал ключ.', 'Роутер не знает ключа с ноутбука Марины и молчит, как будто порта нет.', fix)
  if (own.some((item) => item.disabled)) return strange('WireGuard > Peers: запись Марины выключена. Выдели её и нажми синюю галочку.')
  if (own.length > 0) return strange(`WireGuard > Peers, запись Марины: в поле Interface должен стоять ${first.name}.`)
  if (config.wireguardPeers.some((item) => item.publicKey === first.publicKey)) return strange('WireGuard > Peers: в Public Key вписан ключ самого роутера. Нужен открытый ключ с ноутбука Марины.')
  if (config.wireguardPeers.length > 0) return strange('WireGuard > Peers: Public Key не совпадает с ключом на ноутбуке Марины. Скопируй его из приложения WireGuard целиком.')
  return strange(`WireGuard > Peers > «+»: Public Key с ноутбука Марины, Allowed Address ${PLAN.vpnClient}/32.`)
}

/** Почему туннель WireGuard не поднимется; null - рукопожатие состоялось. */
export function wireguardTrouble(world: World): Trouble | null {
  const noAddress = wanTrouble(world)
  if (noAddress) return noAddress
  const found = findPeer(world)
  if ('node' in found) return found
  const { listenPort } = found.iface
  return closedDoor(world, { protocol: 'udp', dstPort: Number(listenPort) }, `udp, Dst. Port ${listenPort}`) ?? wayOut(world, PLAN.outsideAddress).trouble
}

// ---------- L2TP/IPsec ----------

/** Логин, с которым ноутбук Марины пройдёт проверку L2TP. */
export const l2tpLogin = ({ config }: World) => config.pppSecrets.find((item) => !item.disabled && (item.service === 'l2tp' || item.service === 'any') && item.password !== '')

function serverTrouble({ enabled, useIpsec, ipsecSecret, authentication }: L2tpServer): Trouble | null {
  const where = 'PPP > L2TP Server'
  if (!enabled) return atRouter('L2TP Server выключен.', 'Ноутбук Марины звонит, а L2TP Server на роутере выключен: ответить некому.', `${where}: поставь галочку Enabled.`)
  if (useIpsec === 'no') return atRouter('Шифрования нет.', 'Сам L2TP ничего не шифрует: пароль и картинку с камеры можно подсмотреть по дороге.', `${where}: Use IPsec — required, и впиши IPsec Secret.`)
  if (useIpsec === 'yes') return atRouter('Роутер согласен и без шифрования.', 'Use IPsec стоит yes. Это значит «можно с шифрованием, можно и без», и роутер примет того, кто пришёл с открытым L2TP.', `${where}: Use IPsec — required.`)
  if (ipsecSecret === '') return atRouter('Общего ключа нет.', 'Поле IPsec Secret пустое: роутеру и ноутбуку не о чем договориться, шифрование не начнётся.', `${where}: впиши IPsec Secret. Тот же ключ вводят на ноутбуке.`)
  if (!authentication.includes('mschap2')) return atRouter('Способ проверки пароля не подошёл.', 'Windows проверяет пароль через mschap2, а у роутера эта галочка снята.', `${where}, Authentication: поставь mschap2.`)
  return null
}

function loginTrouble(world: World): Trouble | null {
  const { pppSecrets } = world.config
  const login = l2tpLogin(world)
  if (login) return login.localAddress && login.remoteAddress ? null : atRouter('Адресов для туннеля нет.', `Логин ${login.name} верный, но роутер не знает, какие адреса поставить на концах туннеля.`, `PPP > Secrets, ${login.name}: Local Address ${PLAN.vpnGateway}, Remote Address ${PLAN.vpnClient}.`)
  const [first] = pppSecrets
  const stop = (fix: string) => atRouter('Логин не подошёл.', 'Шифрование есть, а логина для L2TP роутер не нашёл и повесил трубку.', fix)
  if (!first) return stop(`PPP > Secrets > «+»: Name ${PLAN.vpnUser}, Password, Service l2tp.`)
  if (first.disabled) return stop(`PPP > Secrets: логин ${first.name} выключен. Выдели его и нажми синюю галочку.`)
  if (first.password === '') return stop(`PPP > Secrets, ${first.name}: поле Password пустое.`)
  return stop(`PPP > Secrets, ${first.name}: Service ${first.service} пускает в другую службу. Нужен l2tp.`)
}

/** Почему туннель L2TP/IPsec не поднимется; null - Марина подключена. */
export function l2tpTrouble(world: World): Trouble | null {
  return (
    wanTrouble(world) ??
    serverTrouble(world.config.l2tpServer) ??
    // Порядок как в жизни: сначала IPsec договаривается о ключах, потом внутри него едет L2TP.
    closedDoor(world, { protocol: 'udp', dstPort: 500 }, 'udp, Dst. Port 500,4500') ??
    closedDoor(world, { protocol: 'udp', dstPort: 4500 }, 'udp, Dst. Port 500,4500') ??
    closedDoor(world, { protocol: 'ipsec-esp', dstPort: 0 }, 'Protocol 50 (ipsec-esp)') ??
    closedDoor(world, { protocol: 'udp', dstPort: 1701, ipsec: true }, 'udp, Dst. Port 1701, IPsec Policy in ipsec') ??
    loginTrouble(world) ??
    wayOut(world, PLAN.outsideAddress).trouble
  )
}

// ---------- внутри туннеля: от ноутбука к камере и обратно ----------

interface Tunnel {
  /** Адрес ноутбука внутри туннеля. */
  client: string
  /** Через что пакет входит в роутер; у L2TP это временный интерфейс, в настройках его нет. */
  ifaceId: string
  ifaceName: string
}

function throughTunnel(world: World, { client, ifaceId, ifaceName: tunnel }: Tunnel, hops: ProbeHop[]): Leg {
  const { config, runtime } = world
  const { camera } = runtime.hosts
  const noCamera = addressTrouble(world, 'camera')
  if (noCamera) return { hops, trouble: noCamera }

  const packet: Packet = { src: client, dst: camera.address ?? '', protocol: 'tcp', srcPort: 51514, dstPort: Number(PLAN.forwardInnerPort), inIfaceId: ifaceId, outIfaceId: camera.serviceIfaceId ?? '', state: 'new', natState: [] }
  const gate = runFilter(world, 'forward', packet)
  if (!gate.accepted && gate.rule) {
    const forTunnel = (item: AnyRule) => item.action === 'accept' && (item.inIfaceId === ifaceId || (item.srcAddress !== '' && inCidr(client, item.srcAddress)))
    const fix =
      whyNotFired(world, { list: 'Filter Rules', chain: 'forward', packet, winner: gate.rule, meant: forTunnel }) ??
      `${FILTER} > «+»: forward, Src. Address ${client}, Dst. Address ${camera.address}, accept. Поставь выше #${config.filter.indexOf(gate.rule)}.`
    return { hops, trouble: blockedBy(world, gate.rule, 'Туннель поднялся, но дальше к камере Firewall не пустил', fix) }
  }
  const next = [...hops, step('router', `Роутер достаёт пакет из туннеля: от ${client} к ${camera.address}. Firewall пропускает.`)]

  // Камере нужен шлюз, если только правило srcnat не подставило адрес самого роутера.
  const { packet: seen } = applySrcNat(world, packet, routerIpOn(world, camera.serviceIfaceId) ?? '')
  if (seen.src === client) {
    if (inCidr(client, `${camera.address}/${camera.prefix}`)) {
      const trouble: Trouble = { node: 'camera', note: 'Камера ищет ноутбук рядом с собой.', summary: `Адрес ${client} из той же сети, что и камера. Она ищет ноутбук в офисе по MAC и не находит: ответ пропал.`, fix: `Дай туннелю свою маленькую сеть: ${PLAN.vpnGateway} роутеру и ${PLAN.vpnClient} Марине.` }
      return { hops: next, trouble }
    }
    const noGateway = gatewayTrouble(world, 'camera')
    if (noGateway) return { hops: next, trouble: noGateway }
  }
  next.push(step('camera', `Камера отвечает на ${seen.src}.`))
  const answer = answerTo(packet)
  const back = runFilter(world, 'forward', answer)
  if (!back.accepted && back.rule) return { hops: next, trouble: answerLost(world, 'forward', answer, back.rule) }
  next.push(step('router', `Роутер прячет ответ в ${tunnel} и отправляет Марине.`), step('internet', 'Картинка с камеры на ноутбуке Марины.'))
  return { hops: next, trouble: null }
}

function viaWireguard(world: World): Leg {
  const trouble = wireguardTrouble(world)
  const found = findPeer(world)
  if (trouble || 'node' in found) return { hops: [step('internet', `Ноутбук Марины из дома звонит на ${PLAN.wanAddress} по WireGuard.`)], trouble: trouble ?? (found as Trouble) }
  const { iface, peer } = found
  const hops = [step('internet', `Ноутбук Марины поднял туннель: ${PLAN.wanAddress}, порт ${iface.listenPort}.`)]
  if (!peer.allowedAddress.some((net) => inCidr(PLAN.vpnClient, net))) {
    const trouble = atRouter(`Адрес ${PLAN.vpnClient} не из списка.`, `Туннель поднялся, но пакет Марины идёт с адреса ${PLAN.vpnClient}, а в Allowed Address его нет: роутер такой пакет выбрасывает.`, `WireGuard > Peers, запись Марины: Allowed Address ${PLAN.vpnClient}/32.`)
    return { hops, trouble }
  }
  // Без адреса на wireguard1 нет и маршрута: ответ для 10.8.0.2 ушёл бы провайдеру.
  if (findRoute(world, PLAN.vpnClient)?.ifaceId !== iface.id) {
    const trouble = atRouter(`Дороги к ${PLAN.vpnClient} нет.`, `Запрос от Марины роутер примет, а ответ отдаст не туда: он не знает, что ${PLAN.vpnClient} живёт за ${iface.name}.`, `IP > Addresses: нужен адрес ${PLAN.vpnAddress} на ${iface.name}. Проверь и маску /24.`)
    return { hops, trouble }
  }
  return throughTunnel(world, { client: PLAN.vpnClient, ifaceId: iface.id, ifaceName: iface.name }, hops)
}

function viaL2tp(world: World): Leg {
  const trouble = l2tpTrouble(world)
  const login = l2tpLogin(world)
  if (trouble || !login) return { hops: [step('internet', `Ноутбук Марины из дома звонит на ${PLAN.wanAddress} по L2TP/IPsec.`)], trouble }
  const name = `<l2tp-${login.name}>`
  return throughTunnel(world, { client: login.remoteAddress, ifaceId: name, ifaceName: name }, [step('internet', 'Ноутбук Марины договорился о шифре, и роутер принял её логин.')])
}

/** Сотрудник из дома: сначала поднять туннель до роутера, потом внутри него дойти до камеры и получить ответ. */
export const vpnCamera: ExtraProbe = {
  applies: ({ ifaces, l2tpServer, pppSecrets }, version) => (version === 'v7' ? ifaces.some(isWireguard) : l2tpServer.enabled || pppSecrets.length > 0),
  run: (world) => {
    const id = 'vpn-camera'
    const { hops, trouble } = world.version === 'v7' ? viaWireguard(world) : viaL2tp(world)
    if (trouble) return { id, ok: false, hops: [...hops, { node: trouble.node, note: trouble.note, ok: false }], stoppedAt: trouble.node, summary: trouble.summary, fix: trouble.fix }
    const { camera } = world.runtime.hosts
    return { id, ok: true, hops, stoppedAt: null, summary: `Марина из дома открывает камеру по внутреннему адресу ${camera.address}: пакет едет внутри туннеля.`, fix: null }
  },
}
