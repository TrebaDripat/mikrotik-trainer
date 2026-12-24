import { ifaceById, ifaceName } from '@/core/router/edit'
import type { FilterRule, RosVersion, RouterConfig } from '@/core/router/types'
import { inCidr } from '@/shared/net/ip'
import { HOSTS, HOST_IDS, PLAN, type HostId } from '@/shared/net/plan'
import { ruleName, whyNotFired } from './explain'
import { EXTRA_PROBES } from './extra'
import { addressTrouble, gatewayTrouble, openWifiTrouble, WHO } from './hosts'
import { answerLost, answerTo, askName, blockedBy, deviceToInternet, PING, routerToInternet, SITE, step, WAN, wanTrouble, wayOut, type Leg } from './path'
import { applyDstNat, applySrcNat, misses, portHit, runFilter, type AnyRule, type Packet } from './rules'
import type { ProbeHop, ProbeId, ProbeResult } from './types'
import { ipOf, liveAddresses, routerIpOn, worldOf, type World } from './world'

/** Пройдёт ли проверочный пакет через роутер с такими настройками. Чистая функция: решают только настройки и runtimeOf. */
export function runProbe(id: ProbeId, config: RouterConfig, version: RosVersion): ProbeResult {
  return PROBES[id](worldOf(config, version))
}

const PROBES: Record<ProbeId, (world: World) => ProbeResult> = {
  'router-internet': (world) => report('router-internet', routerToInternet(world, PING), `Роутер получил белый адрес ${PLAN.wanAddress}, и ping до ${PLAN.publicDns} проходит.`),
  'laptop-address': (world) => {
    const { address, gateway } = world.runtime.hosts.laptop
    return report('laptop-address', getAddress(world, 'laptop'), `Ноутбук получил адрес ${address}${gateway && ` и шлюз ${gateway}`}.`)
  },
  'camera-address': (world) => report('camera-address', getFixedAddress(world, 'camera'), `За камерой закреплён адрес ${world.runtime.hosts.camera.address}.`),
  'laptop-internet': (world) => report('laptop-internet', openSite(world, 'laptop'), `Ноутбук открывает ${PLAN.siteName}: запрос дошёл, ответ вернулся.`),
  'outside-camera': (world) => report('outside-camera', openCamera(world), `Телефон из мобильного интернета открывает камеру по адресу ${PLAN.wanAddress}:${PLAN.forwardOuterPort}.`),
  'phone-internet': (world) => report('phone-internet', openSite(world, 'phone'), `Телефон по Wi-Fi открывает ${PLAN.siteName}: запрос дошёл, ответ вернулся.`),
  'guest-internet': (world) => report('guest-internet', openSite(world, 'guest'), `Гость открывает ${PLAN.siteName} по гостевому Wi-Fi.`),
  'guest-isolation': guestIsolation,
  'router-closed': EXTRA_PROBES['router-closed'].run,
  'guest-speed': EXTRA_PROBES['guest-speed'].run,
  'vpn-camera': EXTRA_PROBES['vpn-camera'].run,
  'router-care': EXTRA_PROBES['router-care'].run,
}

function report(id: ProbeId, { hops, trouble }: Leg, success: string): ProbeResult {
  if (!trouble) return { id, ok: true, hops, stoppedAt: null, summary: success, fix: null }
  return { id, ok: false, hops: [...hops, { node: trouble.node, note: trouble.note, ok: false }], stoppedAt: trouble.node, summary: trouble.summary, fix: trouble.fix }
}

// ---------- адрес по DHCP ----------

function getAddress(world: World, id: HostId): Leg {
  const host = world.runtime.hosts[id]
  const trouble = addressTrouble(world, id)
  const ask = step(id, `${WHO[id].name} просит адрес у всех сразу.`)
  // Без сети Wi-Fi устройству и спросить негде: обрыв на нём самом.
  if (trouble) return { hops: trouble.node === id ? [] : [ask], trouble }
  const given = step('router', `DHCP-сервер на ${ifaceName(world.config, host.serviceIfaceId ?? '')} выдаёт ${host.address}.`)
  return { hops: [ask, given, step(id, `Адрес ${host.address}${host.gateway && `, шлюз ${host.gateway}`}.`)], trouble: null }
}

function getFixedAddress(world: World, id: HostId): Leg {
  const leg = getAddress(world, id)
  const host = world.runtime.hosts[id]
  if (leg.trouble || host.source === 'static-lease') return leg
  const { mac, hostName } = HOSTS[id]
  const off = world.config.leases.some((lease) => lease.disabled && lease.mac.toUpperCase() === mac)
  return {
    hops: leg.hops.slice(0, 1),
    trouble: {
      node: 'router',
      note: `Адрес ${host.address} выдан на время.`,
      summary: `${WHO[id].name} получает ${host.address}, но адрес не закреплён: в другой раз он может быть другим.`,
      fix: off ? 'IP > DHCP Server > Leases: закреплённая аренда выключена. Выдели её и нажми синюю галочку.' : `IP > DHCP Server > Leases: выдели ${hostName} и нажми Make Static.`,
    },
  }
}

// ---------- сайт ----------

function openSite(world: World, id: HostId): Leg {
  const address = getAddress(world, id)
  if (address.trouble) return address
  const open = openWifiTrouble(world, id)
  if (open) return { hops: [], trouble: open }
  const name = askName(world, id)
  if (name.trouble) return name
  const leg = deviceToInternet(world, id, SITE)
  return leg.trouble ? leg : { ...leg, hops: [...leg.hops, step(id, 'Страница открылась.')] }
}

// ---------- проброс порта на камеру ----------

/** Камера показывает картинку только на этом порту. */
const CAMERA_PORT = Number(PLAN.forwardInnerPort)
const NAT = 'IP > Firewall > NAT'
const FILTER = 'IP > Firewall > Filter Rules'

function openCamera(world: World): Leg {
  const { config, runtime } = world
  const { camera } = runtime.hosts
  const door = `${PLAN.wanAddress}:${PLAN.forwardOuterPort}`
  const hops: ProbeHop[] = [step('internet', `Телефон снаружи стучится на ${door}.`)]
  const stop = (node: 'router' | 'camera', note: string, summary: string, fix: string): Leg => ({ hops, trouble: { node, note, summary, fix } })

  const noAddress = wanTrouble(world)
  if (noAddress) return { hops, trouble: noAddress }

  // Сначала dst-nat: он решает, кому достанется пакет.
  const knock: Packet = { src: PLAN.outsideAddress, dst: PLAN.wanAddress, protocol: 'tcp', srcPort: 40512, dstPort: Number(PLAN.forwardOuterPort), inIfaceId: WAN, outIfaceId: '', state: 'new', natState: [] }
  const { packet: inner, rule } = applyDstNat(world, knock, PLAN.wanAddress)
  if (!rule || rule.action === 'accept') {
    const fix =
      whyNotFired(world, { list: 'NAT', chain: 'dstnat', packet: knock, winner: rule, meant: (item) => ['dst-nat', 'netmap', 'redirect'].includes(item.action) }) ??
      `${NAT} > «+»: dstnat, tcp, Dst. Port ${PLAN.forwardOuterPort}, Action dst-nat, To Addresses ${PLAN.cameraAddress}, To Ports ${CAMERA_PORT}.`
    return stop('router', `Для порта ${PLAN.forwardOuterPort} проброса нет.`, `Пакет на порт ${PLAN.forwardOuterPort} дошёл до роутера, а кому его отдать, роутер не знает.`, fix)
  }
  const natNumber = `правило #${config.nat.indexOf(rule)}`
  const noCamera = addressTrouble(world, 'camera')
  if (noCamera) return { hops, trouble: noCamera }
  if (liveAddresses(world).some((item) => ipOf(item.address) === inner.dst)) {
    const reason = rule.action === 'redirect' ? 'Action redirect оставляет пакет самому роутеру' : rule.toAddresses ? `To Addresses ${inner.dst} — это сам роутер` : 'поле To Addresses пустое'
    return stop('router', 'Пакет остался у роутера.', `Правило проброса сработало, но до камеры пакет не дошёл: ${reason}.`, `${NAT}, ${natNumber}: Action dst-nat, To Addresses ${camera.address}, To Ports ${CAMERA_PORT}.`)
  }
  if (inner.dst !== camera.address) {
    const other = HOST_IDS.find((id) => runtime.hosts[id].address === inner.dst)
    const there = other ? `это ${WHO[other].name.toLowerCase()}` : 'там никого нет'
    const fix = camera.source === 'static-lease' ? `${NAT}, ${natNumber}: To Addresses ${camera.address}.` : `IP > DHCP Server > Leases: закрепи камеру кнопкой Make Static и поставь ей Address ${inner.dst}.`
    return stop('router', `Проброс ведёт на ${inner.dst}.`, `Проброс ведёт на ${inner.dst}, а ${there}. Адрес камеры сейчас ${camera.address}.`, fix)
  }

  // Потом Firewall: он видит уже внутренний адрес и порт.
  const packet: Packet = { ...inner, outIfaceId: camera.serviceIfaceId ?? '' }
  const gate = runFilter(world, 'forward', packet)
  if (packet.dstPort !== CAMERA_PORT) {
    // Причина в NAT, даже если пакет до камеры не доехал: разрешающее правило ждёт порт камеры.
    const reason = rule.toPorts ? `Проброс ведёт на порт ${packet.dstPort}` : `Поле To Ports пустое, порт остался ${packet.dstPort}`
    if (gate.accepted) hops.push(step('router', `Роутер передаёт пакет на ${packet.dst}:${packet.dstPort}.`))
    return stop(gate.accepted ? 'camera' : 'router', `Порт ${packet.dstPort} камера не слушает.`, `${reason}, а камера отвечает только на порту ${CAMERA_PORT}.`, `${NAT}, ${natNumber}: To Ports ${CAMERA_PORT}.`)
  }
  if (!gate.accepted && gate.rule) {
    const aboutPort = ({ dstPort }: AnyRule) => dstPort !== '' && [CAMERA_PORT, Number(PLAN.forwardOuterPort)].some((port) => portHit(dstPort, port))
    const forCamera = (item: AnyRule) => item.action === 'accept' && (item.dstAddress !== '' || aboutPort(item) || ('connectionNatState' in item && item.connectionNatState.length > 0))
    const fix =
      whyNotFired(world, { list: 'Filter Rules', chain: 'forward', packet, winner: gate.rule, meant: forCamera }) ??
      `${FILTER} > «+»: forward, tcp, Dst. Address ${camera.address}, Dst. Port ${CAMERA_PORT}, accept. Поставь выше #${config.filter.indexOf(gate.rule)}.`
    return { hops, trouble: blockedBy(world, gate.rule, 'Firewall не пустил пакет к камере', fix) }
  }
  hops.push(step('router', `Роутер меняет получателя на ${packet.dst}:${packet.dstPort}, и Firewall пропускает пакет.`))

  // Ответ камеры: ей нужен шлюз, если только masquerade не подставил адрес самого роутера.
  const { packet: seen } = applySrcNat(world, packet, routerIpOn(world, camera.serviceIfaceId) ?? '')
  const noGateway = inCidr(seen.src, `${camera.address}/${camera.prefix}`) ? null : gatewayTrouble(world, 'camera')
  if (noGateway) return { hops, trouble: noGateway }
  hops.push(step('camera', `Камера отвечает с порта ${CAMERA_PORT}.`))
  const answer = answerTo(packet, ['dstnat'])
  const back = runFilter(world, 'forward', answer)
  if (!back.accepted && back.rule) return { hops, trouble: answerLost(world, 'forward', answer, back.rule) }
  const out = wayOut(world, PLAN.outsideAddress)
  if (out.trouble) return { hops, trouble: out.trouble }
  hops.push(step('router', `Роутер ставит на ответ свой адрес ${door}.`), step('internet', 'Картинка с камеры на экране телефона.'))
  return { hops, trouble: null }
}

// ---------- изоляция гостей ----------

/** Чем гость может попробовать зайти: веб-страница, общие папки, ping. */
const KNOCKS = [
  { protocol: 'tcp', dstPort: 80 },
  { protocol: 'tcp', dstPort: 445 },
  { protocol: 'icmp', dstPort: 0 },
] as const

/** Успех здесь - остановленный пакет: гость не должен видеть домашние устройства. */
function guestIsolation(world: World): ProbeResult {
  const id = 'guest-isolation'
  const { config, runtime } = world
  const { guest } = runtime.hosts
  const noGuest = getAddress(world, 'guest')
  if (noGuest.trouble) return report(id, noGuest, '')
  const homes = (['laptop', 'camera'] as const).filter((home) => addressTrouble(world, home) === null)
  if (homes.length === 0) {
    const nobody = { node: 'router', note: 'Домашние устройства без адресов.', summary: 'Проверить не на ком: ни у ноутбука, ни у камеры нет адреса.', fix: addressTrouble(world, 'laptop')?.fix ?? null } as const
    return report(id, { hops: [step('guest', 'Гость ищет домашние устройства.')], trouble: nobody }, '')
  }

  let stopped: FilterRule | null = null
  for (const home of homes) {
    const { address, serviceIfaceId } = runtime.hosts[home]
    const start = step('guest', `Гость пробует открыть ${WHO[home].it} ${address}.`)
    const leaked = (road: string, summary: string, fix: string): ProbeResult => ({
      id,
      ok: false,
      hops: [start, step('router', road), { node: home, note: 'Пакет гостя дошёл, хотя не должен.', ok: false }],
      stoppedAt: null,
      summary,
      fix,
    })
    if (serviceIfaceId === guest.serviceIfaceId) {
      return leaked('Мост передаёт пакет напрямую, Firewall его не видит.', `Гость сидит в одной сети с домашними устройствами и открывает ${WHO[home].it} напрямую.`, sameNetworkFix(world, home))
    }
    for (const knock of KNOCKS) {
      const packet: Packet = { src: guest.address ?? '', dst: address ?? '', srcPort: knock.protocol === 'icmp' ? 0 : 51514, ...knock, inIfaceId: guest.serviceIfaceId ?? '', outIfaceId: serviceIfaceId ?? '', state: 'new', natState: [] }
      const verdict = runFilter(world, 'forward', packet)
      if (!verdict.accepted) {
        stopped = verdict.rule
        continue
      }
      const road = `из ${ifaceName(config, packet.inIfaceId)} в ${ifaceName(config, packet.outIfaceId)}`
      return leaked(`Роутер сам передаёт пакет ${road}.`, `Гость достаёт до ${WHO[home].of}: ни одно правило не остановило пакет ${road}.`, noBarrierFix(world, packet, verdict.rule))
    }
  }
  const name = stopped ? ruleName(config.filter, stopped) : 'Firewall'
  const all = homes.map((home) => WHO[home].it)
  return {
    id,
    ok: true,
    hops: [step('guest', `Гость пробует открыть ${all.join(' и ')}.`), step('router', `Firewall остановил пакет: ${name}.`)],
    stoppedAt: 'router',
    summary: `Гость не может открыть ${all.length > 1 ? `ни ${all.join(', ни ')}` : all[0]}: пакет остановило ${name}.`,
    fix: null,
  }
}

/** Гость и домашнее устройство оказались в одной сети: где перепутана метка VLAN. */
function sameNetworkFix(world: World, home: HostId): string {
  const { config, runtime, version } = world
  const { guest } = runtime.hosts
  const place = (id: HostId) => runtime.bridgePorts.find((port) => port.ifaceId === runtime.hosts[id].portId && !port.disabled)
  const guestPort = place('guest')
  const homePort = place(home)
  const bridge = ifaceById(config, guestPort?.bridgeId ?? '')
  const pvid = bridge?.kind === 'bridge' ? bridge.pvid : 1
  const portTab = (id: HostId) => `Bridge > Ports, ${ifaceName(config, runtime.hosts[id].portId ?? '')} > вкладка VLAN`
  if (guest.vlan !== null && homePort && homePort.pvid !== pvid) return `${portTab(home)}: верни PVID ${pvid}.`
  if (version === 'v7' && guestPort?.dynamic) return `WiFi > Datapath: в профиле гостей впиши VLAN ID ${PLAN.guestVlan}.`
  if (guestPort?.pvid === pvid) return `${portTab('guest')}: PVID ${PLAN.guestVlan}.`
  return `Bridge > Bridge, ${bridge?.name ?? 'мост'} > вкладка VLAN: поставь галочку VLAN Filtering. Пока её нет, метки не работают.`
}

/** Сети разные, но роутер пропускает между ними: какого правила не хватает или почему оно молчит. */
function noBarrierFix(world: World, packet: Packet, winner: FilterRule | null): string {
  const { config } = world
  const forGuests = (item: AnyRule) =>
    (item.action === 'drop' || item.action === 'reject') &&
    // Правила про интернет и про чужие состояния соединений писали не для гостей.
    item.inIfaceId !== WAN &&
    (!('connectionState' in item) || item.connectionState.length === 0 || item.connectionState.includes('new')) &&
    [item.inIfaceId, item.outIfaceId, item.srcAddress, item.dstAddress].some(Boolean)
  // Правило стоит верно, но закрывает только один протокол или порт.
  const narrow = config.filter.find((item) => {
    const wrong = misses(item, 'forward', packet, world)
    return forGuests(item) && !item.disabled && wrong.length > 0 && wrong.every((field) => field === 'protocol' || field === 'dstPort')
  })
  if (narrow) return `${FILTER}, правило #${config.filter.indexOf(narrow)}: очисти Protocol и Dst. Port, сейчас оно закрывает только часть дверей.`
  return (
    whyNotFired(world, { list: 'Filter Rules', chain: 'forward', packet, winner, meant: forGuests }) ??
    `${FILTER} > «+»: Chain forward, In. Interface ${ifaceName(config, packet.inIfaceId)}, Out. Interface ${ifaceName(config, packet.outIfaceId)}, Action drop.${winner ? ` Поставь выше #${config.filter.indexOf(winner)}.` : ''}`
  )
}
