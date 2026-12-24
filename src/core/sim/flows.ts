import { inCidr } from '@/shared/net/ip'
import { PLAN, type HostId } from '@/shared/net/plan'
import { runProbe } from './evaluate'
import { addressTrouble, gatewayTrouble } from './hosts'
import { askName, deviceToInternet, SITE, WAN, type Goal } from './path'
import { applyDstNat, applySrcNat, runFilter, type Packet } from './rules'
import { ipOf, liveAddresses, type World } from './world'

/** Что стало с разговором: по этому Torch и Connections показывают разное. */
export type FlowState =
  /** Туда и обратно. */
  | 'works'
  /** Ответ до роутера дошёл, а дальше его не пустил Firewall. */
  | 'answer-lost'
  /** Запрос ушёл, ответа нет. */
  | 'no-answer'
  /** Запрос дошёл до роутера и дальше него не ушёл. */
  | 'stuck'

/** Один разговор устройства. src - всегда устройство офиса, dst - собеседник. */
export interface Flow {
  id: string
  host: HostId
  src: string
  srcPort: number
  dst: string
  dstPort: number
  protocol: 'tcp' | 'udp'
  /** Порт роутера, к которому подключено устройство, и интерфейс, где у роутера адрес в его сети. */
  portId: string
  ifaceId: string
  /** С каким адресом пакет вышел в интернет; null - не вышел. */
  sentFrom: string | null
  state: FlowState
  /** Скорость, бит/с: к устройству и от него. */
  down: number
  up: number
  /** Разговор начали снаружи, через проброс порта. */
  inbound: boolean
}

/** Звонок в мессенджере: адрес собеседника программа уже знает, имена ей не нужны. */
const CALL: Goal = { dst: '198.51.100.61', protocol: 'udp', dstPort: 3478, name: '198.51.100.61' }
/** Одни запросы без ответов: капля трафика. */
const KNOCKING = 1_200

function speeds(world: World, id: HostId): { down: number; up: number } {
  if (id === 'laptop') return { down: 8_200_000, up: 310_000 }
  if (id === 'phone') return { down: 3_400_000, up: 120_000 }
  return runProbe('guest-speed', world.config, world.version).ok ? { down: 9_200_000, up: 240_000 } : { down: 48_000_000, up: 1_100_000 }
}

function talk(world: World, id: HostId, goal: Goal, srcPort: number, rate: { down: number; up: number }): Flow {
  const { address, serviceIfaceId, portId } = world.runtime.hosts[id]
  const leg = deviceToInternet(world, id, goal)
  const left = leg.trouble?.node === 'internet' || leg.hops.some((hop) => hop.node === 'internet')
  const state = !leg.trouble ? 'works' : !left ? 'stuck' : leg.trouble.node === 'internet' ? 'no-answer' : 'answer-lost'
  const protocol = goal.protocol === 'udp' ? 'udp' : 'tcp'
  const packet: Packet = { src: address!, dst: goal.dst, protocol, srcPort, dstPort: goal.dstPort, inIfaceId: serviceIfaceId!, outIfaceId: WAN, state: 'new', natState: [] }
  const sentFrom = left ? applySrcNat(world, packet, PLAN.wanAddress).packet.src : null
  const flow = { id: `${id}-${goal.dstPort}`, host: id, src: address!, srcPort, dst: goal.dst, dstPort: goal.dstPort, protocol, portId: portId!, ifaceId: serviceIfaceId!, sentFrom, inbound: false } as const
  return state === 'works' ? { ...flow, state, ...rate } : { ...flow, state, down: 0, up: KNOCKING }
}

/** Вопрос «какой адрес у сайта», на который не ответили: дальше него программа не идёт. */
function question(world: World, id: HostId): Flow[] {
  const { address, serviceIfaceId, portId, dns } = world.runtime.hosts[id]
  const [server] = dns
  if (!server) return []
  if (!liveAddresses(world).some((item) => ipOf(item.address) === server)) return [talk(world, id, { dst: server, protocol: 'udp', dstPort: 53, name: server }, 53124, { down: KNOCKING, up: KNOCKING })]
  const packet: Packet = { src: address!, dst: server, protocol: 'udp', srcPort: 53124, dstPort: 53, inIfaceId: serviceIfaceId!, outIfaceId: '', state: 'new', natState: [] }
  const heard = runFilter(world, 'input', packet).accepted
  return [{ id: `${id}-53`, host: id, src: address!, srcPort: 53124, dst: server, dstPort: 53, protocol: 'udp', portId: portId!, ifaceId: serviceIfaceId!, sentFrom: null, state: heard ? 'no-answer' : 'stuck', down: 0, up: KNOCKING, inbound: false }]
}

/** Охранник с телефона открывает камеру через проброс порта. Нет подходящего правила NAT - нет и разговора. */
function cameraFlow(world: World): Flow[] {
  const { camera } = world.runtime.hosts
  const knock: Packet = { src: PLAN.outsideAddress, dst: PLAN.wanAddress, protocol: 'tcp', srcPort: 40512, dstPort: Number(PLAN.forwardOuterPort), inIfaceId: WAN, outIfaceId: '', state: 'new', natState: [] }
  if (!world.runtime.wan) return []
  const { packet, rule } = applyDstNat(world, knock, PLAN.wanAddress)
  if (!rule || rule.action === 'accept') return []
  const net = liveAddresses(world).find((item) => item.ifaceId !== WAN && inCidr(packet.dst, item.address))
  if (!net) return []
  const ok = runProbe('outside-camera', world.config, world.version).ok
  const passed = runFilter(world, 'forward', { ...packet, outIfaceId: net.ifaceId }).accepted
  return [
    {
      id: 'camera-80',
      host: 'camera',
      src: packet.dst,
      srcPort: packet.dstPort,
      dst: knock.src,
      dstPort: knock.srcPort,
      protocol: 'tcp',
      portId: packet.dst === camera.address ? camera.portId! : '',
      ifaceId: net.ifaceId,
      sentFrom: PLAN.wanAddress,
      state: ok ? 'works' : passed ? 'no-answer' : 'stuck',
      down: ok ? 90_000 : KNOCKING,
      up: ok ? 2_100_000 : 0,
      inbound: true,
    },
  ]
}

/** Кто сейчас разговаривает через роутер. Устройства без адреса или с чужим шлюзом до него не доходят, их здесь нет. */
export function flowsOf(world: World): Flow[] {
  const talking = (['laptop', 'phone', 'guest'] as const).filter((id) => addressTrouble(world, id) === null && gatewayTrouble(world, id) === null)
  const own = talking.flatMap((id, index) => {
    const web = askName(world, id).trouble ? question(world, id) : [talk(world, id, SITE, 51514 + index * 137, speeds(world, id))]
    return id === 'laptop' ? [...web, talk(world, id, CALL, 50022, { down: 96_000, up: 94_000 })] : web
  })
  return [...own, ...cameraFlow(world)]
}
