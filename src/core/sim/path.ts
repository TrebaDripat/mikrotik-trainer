import { ifaceById, ifaceName } from '@/core/router/edit'
import type { FilterRule, NatRule } from '@/core/router/types'
import { addressKind, inCidr, parseIp } from '@/shared/net/ip'
import { HOST_IDS, PLAN, type HostId } from '@/shared/net/plan'
import { ruleName, whyNotFired } from './explain'
import { gatewayTrouble, networkFix, WHO, type Trouble } from './hosts'
import { applyDstNat, applySrcNat, misses, portHit, runFilter, type AnyRule, type Chain, type Packet, type Translated } from './rules'
import type { MapNodeId, ProbeHop } from './types'
import { findRoute, ipOf, isBridged, liveAddresses, routerIpOn, type Route, type World } from './world'

/** Кусок пути: узлы, которые пакет прошёл, и место, где он остановился. */
export interface Leg {
  hops: ProbeHop[]
  trouble: Trouble | null
}

export const step = (node: MapNodeId, note: string): ProbeHop => ({ node, note, ok: true })
const stopAt = (node: MapNodeId, note: string, summary: string, fix: string | null): Trouble => ({ node, note, summary, fix })

/** Кабель провайдера воткнут в первый порт. */
export const WAN = 'ether1'

export interface Goal {
  dst: string
  protocol: Packet['protocol']
  dstPort: number
  /** Кто отвечает на том конце. */
  name: string
}

export const SITE: Goal = { dst: PLAN.siteAddress, protocol: 'tcp', dstPort: 443, name: PLAN.siteName }
export const PING: Goal = { dst: PLAN.publicDns, protocol: 'icmp', dstPort: 0, name: PLAN.publicDns }
const dnsAt = (server: string): Goal => ({ dst: server, protocol: 'udp', dstPort: 53, name: server })

const newPacket = (goal: Goal, src: string, inIfaceId: string, outIfaceId: string): Packet => ({
  src,
  dst: goal.dst,
  protocol: goal.protocol,
  srcPort: goal.protocol === 'icmp' ? 0 : 51514,
  dstPort: goal.dstPort,
  inIfaceId,
  outIfaceId,
  state: 'new',
  natState: [],
})

/** Ответ: отправитель и получатель меняются местами, а соединение роутер уже знает. */
export const answerTo = (packet: Packet, natState: Packet['natState'] = []): Packet => ({
  src: packet.dst,
  dst: packet.src,
  protocol: packet.protocol,
  srcPort: packet.dstPort,
  dstPort: packet.srcPort,
  inIfaceId: packet.outIfaceId,
  outIfaceId: packet.inIfaceId,
  state: 'established',
  natState,
})

// ---------- причины обрыва ----------

/** Есть ли у роутера белый адрес на кабеле провайдера. */
export function wanTrouble(world: World): Trouble | null {
  const { config } = world
  const wan = ifaceName(config, WAN)
  const stop = (summary: string, fix: string) => stopAt('router', 'У роутера нет адреса от провайдера.', summary, fix)
  if (ifaceById(config, WAN)?.disabled) return stop(`Порт ${wan} выключен, а в нём кабель провайдера.`, `Interfaces: выдели ${wan} и нажми синюю галочку.`)
  if (isBridged(world, WAN)) return stop(`${wan} лежит внутри моста, и адрес от провайдера роутер не получит.`, `Bridge > Ports: удали строку ${wan}, кабелю провайдера в мосту не место.`)
  if (liveAddresses(world).some((item) => item.ifaceId === WAN && ipOf(item.address) === PLAN.wanAddress)) return null
  if (config.dhcpClients.some((client) => client.ifaceId === WAN)) return stop(`DHCP Client на ${wan} выключен: адрес у провайдера никто не просит.`, 'IP > DHCP Client: выдели строку и нажми синюю галочку.')
  const [other] = config.dhcpClients
  if (other) return stop(`DHCP Client стоит на ${ifaceName(config, other.ifaceId)}, а кабель провайдера воткнут в ${wan}.`, `IP > DHCP Client: открой запись и выбери Interface ${wan}.`)
  return stop('Роутер ещё не попросил адрес у провайдера, поэтому интернета у него нет.', `IP > DHCP Client > «+»: Interface ${wan}.`)
}

/** Дорога наружу: сначала адрес от провайдера, потом маршрут. */
export function wayOut(world: World, dst: string): { route: Route; trouble: null } | { route: null; trouble: Trouble } {
  const { config } = world
  const noAddress = wanTrouble(world)
  if (noAddress) return { route: null, trouble: noAddress }
  const route = findRoute(world, dst)
  if (!route) {
    const client = config.dhcpClients.some((item) => !item.disabled && item.ifaceId === WAN)
    const fix = client ? `IP > DHCP Client, ${ifaceName(config, WAN)}: Add Default Route — yes.` : `IP > Routes > «+»: Dst. Address 0.0.0.0/0, Gateway ${PLAN.ispGateway}.`
    return { route: null, trouble: stopAt('router', 'Маршрута в интернет нет.', 'Адрес от провайдера есть, а маршрута в интернет нет: роутер не знает, куда отправить пакет.', fix) }
  }
  // Сервер имён провайдера стоит в той же сети, что и наш белый адрес: до него дорога прямая, без шлюза.
  const nearby = route.gateway === '' && inCidr(dst, `${PLAN.ispGateway}/${PLAN.wanPrefix}`)
  if (route.ifaceId === WAN && (route.gateway === PLAN.ispGateway || nearby)) return { route, trouble: null }
  const where = route.gateway === '' ? `в ${ifaceName(config, route.ifaceId)}` : `на ${route.gateway}`
  const fix = route.gateway === '' ? `IP > Addresses: из-за адреса на ${ifaceName(config, route.ifaceId)} роутер считает ${dst} соседом. Проверь маску.` : `IP > Routes: исправь или удали маршрут ${route.dstAddress}, его Gateway ведёт не туда.`
  return { route: null, trouble: stopAt('router', `Пакет ушёл ${where}.`, `По маршруту ${route.dstAddress} пакет ушёл ${where}, а провайдер — это ${PLAN.ispGateway}.`, fix) }
}

/** Запрещающее правило Firewall поймало пакет. what - начало фразы: кого и куда не пустили. */
export function blockedBy(world: World, rule: FilterRule, what: string, fix: string): Trouble {
  const name = ruleName(world.config.filter, rule)
  return stopAt('router', `Firewall остановил пакет: ${name}.`, `${what}: сработало ${name}.`, fix)
}

/**
 * Разрешающее правило, которое ученик писал для пакетов из дома: стоит ниже запрета, выключено или смотрит на порт внутри моста.
 * Правила для ответов и для пакетов снаружи не в счёт: советовать менять их нельзя.
 */
const meantForHome = (world: World, chain: Chain, packet: Packet) => (item: AnyRule): boolean =>
  item.action === 'accept' &&
  item.inIfaceId !== WAN &&
  [item.inIfaceId, item.outIfaceId, item.srcAddress].some(Boolean) &&
  misses(item, chain, packet, world).every((field) => (field === 'inIfaceId' || field === 'outIfaceId') && isBridged(world, item[field]))

/** Запрос прошёл, а ответ на него Firewall выбросил: не хватает accept для established. */
export function answerLost(world: World, chain: 'input' | 'forward', packet: Packet, rule: FilterRule): Trouble {
  const { filter } = world.config
  const name = ruleName(filter, rule)
  const fix =
    whyNotFired(world, { list: 'Filter Rules', chain, packet, winner: rule, meant: (item) => 'connectionState' in item && item.chain === chain && item.action === 'accept' && item.connectionState.includes('established') }) ??
    `IP > Firewall > Filter Rules: добавь в ${chain} accept с Connection State established, related и поставь выше #${filter.indexOf(rule)}.`
  return stopAt('router', `Firewall выбросил ответ: ${name}.`, `Ответ пришёл, но Firewall его выбросил: сработало ${name}.`, fix)
}

/** Пакет дошёл до провайдера с таким обратным адресом, на который ответ не вернётся. */
function wrongSender(world: World, before: Packet, { packet: sent, rule }: Translated): Trouble {
  const { nat } = world.config
  const path = 'IP > Firewall > NAT'
  if (sent.src !== before.src) {
    return stopAt('internet', `Пакет пришёл с адреса ${sent.src}.`, `Роутер подставил адрес ${sent.src}, а его белый адрес — ${PLAN.wanAddress}. Ответ придёт не к нему.`, `${path}, ${rule ? `правило #${nat.indexOf(rule)}: ` : ''}Action masquerade или To Addresses ${PLAN.wanAddress}.`)
  }
  const fix =
    rule && rule.action !== 'accept'
      ? `${path}, правило #${nat.indexOf(rule)}: поле To Addresses пустое. Впиши ${PLAN.wanAddress} или выбери masquerade.`
      : (whyNotFired(world, { list: 'NAT', chain: 'srcnat', packet: before, winner: rule, meant: (item) => ['masquerade', 'src-nat', 'netmap'].includes(item.action) }) ??
        `${path} > «+»: Chain srcnat, Out. Interface ${ifaceName(world.config, WAN)}, Action masquerade.`)
  return stopAt('internet', `Пакет пришёл с серого адреса ${sent.src}.`, `Роутер выпустил пакет, но не подменил адрес: в интернете серому адресу ${sent.src} никто не ответит.`, fix)
}

/** Правило проброса без In. Interface ловит и пакеты из дома. */
function hijackedBy(world: World, rule: NatRule, id: HostId): Trouble {
  const number = `#${world.config.nat.indexOf(rule)}`
  return stopAt(
    'router',
    `Правило NAT ${number} перехватило пакет.`,
    `Правило NAT ${number} (${rule.action}) поймало пакет ${WHO[id].of} и увело его в сторону.`,
    `IP > Firewall > NAT, правило ${number}: поставь In. Interface ${ifaceName(world.config, WAN)}, чтобы оно ловило только пакеты снаружи.`,
  )
}

// ---------- дорога в интернет и обратно ----------

/** Пакет самого роутера: цепочка output, интернет, ответ через input. */
export function routerToInternet(world: World, goal: Goal): Leg {
  const { filter } = world.config
  const out = wayOut(world, goal.dst)
  if (out.trouble) return { hops: [], trouble: out.trouble }
  const packet = newPacket(goal, PLAN.wanAddress, '', out.route.ifaceId)
  const exit = runFilter(world, 'output', packet)
  if (!exit.accepted && exit.rule) return { hops: [], trouble: blockedBy(world, exit.rule, 'Firewall не выпустил пакет самого роутера', `IP > Firewall > Filter Rules: выключи правило #${filter.indexOf(exit.rule)} в chain output.`) }
  const sent = applySrcNat(world, packet, PLAN.wanAddress)
  const hops = [step('router', `Роутер шлёт пакет на ${goal.name} от имени ${sent.packet.src}.`)]
  if (sent.packet.src !== PLAN.wanAddress) return { hops, trouble: wrongSender(world, packet, sent) }
  hops.push(step('internet', `${goal.name} отвечает на ${PLAN.wanAddress}.`))
  const answer = answerTo(packet)
  const enter = runFilter(world, 'input', answer)
  if (!enter.accepted && enter.rule) return { hops, trouble: answerLost(world, 'input', answer, enter.rule) }
  hops.push(step('router', 'Ответ вернулся к роутеру.'))
  return { hops, trouble: null }
}

/** Пакет устройства: шлюз, маршрут, Firewall, подмена адреса, интернет и ответ обратно. */
export function deviceToInternet(world: World, id: HostId, goal: Goal): Leg {
  const { config, runtime } = world
  const host = runtime.hosts[id]
  const who = WHO[id]
  const noGateway = gatewayTrouble(world, id)
  if (noGateway) return { hops: [], trouble: noGateway }
  const hops = [step(id, goal.protocol === 'udp' ? `${who.name} спрашивает у ${goal.dst}, где ${PLAN.siteName}.` : `${who.name} знает адрес сайта и отдаёт пакет шлюзу ${host.gateway}.`)]

  const inIfaceId = host.serviceIfaceId ?? ''
  const first = newPacket(goal, host.address ?? '', inIfaceId, '')
  const caught = applyDstNat(world, first, routerIpOn(world, inIfaceId) ?? '')
  if (caught.rule && caught.packet.dst !== first.dst) return { hops, trouble: hijackedBy(world, caught.rule, id) }

  const out = wayOut(world, goal.dst)
  if (out.trouble) return { hops, trouble: out.trouble }
  const packet = { ...first, outIfaceId: out.route.ifaceId }
  const gate = runFilter(world, 'forward', packet)
  if (!gate.accepted && gate.rule) {
    const fix =
      whyNotFired(world, { list: 'Filter Rules', chain: 'forward', packet, winner: gate.rule, meant: meantForHome(world, 'forward', packet) }) ??
      `IP > Firewall > Filter Rules: выключи правило #${config.filter.indexOf(gate.rule)} или поставь выше него accept для ${ifaceName(config, inIfaceId)}.`
    return { hops, trouble: blockedBy(world, gate.rule, `Firewall не выпустил пакет ${who.of}`, fix) }
  }
  const sent = applySrcNat(world, packet, PLAN.wanAddress)
  if (sent.packet.src !== PLAN.wanAddress) {
    hops.push(step('router', sent.packet.src === packet.src ? `Роутер выпускает пакет, но адрес отправителя остаётся ${packet.src}.` : `Роутер ставит отправителем ${sent.packet.src}.`))
    return { hops, trouble: wrongSender(world, packet, sent) }
  }
  hops.push(step('router', `Роутер меняет серый адрес ${packet.src} на белый ${sent.packet.src}.`), step('internet', `${goal.name} отвечает на ${sent.packet.src}.`))
  const answer = answerTo(packet, ['srcnat'])
  const back = runFilter(world, 'forward', answer)
  if (!back.accepted && back.rule) return { hops, trouble: answerLost(world, 'forward', answer, back.rule) }
  hops.push(step('router', `Роутер помнит, кто спрашивал, и возвращает ответ на ${host.address}.`))
  return { hops, trouble: null }
}

// ---------- DNS ----------

/** Отвечает ли по этому адресу сервер имён. Соседей сайта и провайдера в учебной сети нет, остальные белые адреса считаем настоящими серверами: 8.8.8.8, 1.1.1.1. */
const isDnsServer = (ip: string): boolean => ip === PLAN.ispDns || (addressKind(ip) === 'public' && !inCidr(ip, `${PLAN.ispGateway}/${PLAN.wanPrefix}`) && !inCidr(ip, `${PLAN.siteAddress}/24`))

/** Первый удачный ответ. Если молчат все, важнее всего причина, по которой не ответил первый сервер. */
function firstAnswer(servers: string[], ask: (server: string) => Leg): Leg | null {
  let failed: Leg | null = null
  for (const server of servers) {
    const leg = ask(server)
    if (!leg.trouble) return leg
    failed ??= leg
  }
  return failed
}

/** Роутер сам узнаёт адрес сайта у серверов из IP > DNS. */
function routerAsksName(world: World): Leg {
  const { runtime } = world
  const advice = `IP > DNS: впиши в Servers, например, ${PLAN.publicDns}.`
  const lost = (summary: string, node: MapNodeId = 'router', hops: ProbeHop[] = []): Leg => ({ hops, trouble: stopAt(node, 'Адрес сайта узнать не у кого.', summary, advice) })
  // Без адреса от провайдера списка серверов тоже нет: говорим про причину, а не про следствие.
  const noAddress = wanTrouble(world)
  if (noAddress) return { hops: [], trouble: noAddress }
  const own = liveAddresses(world).map((item) => ipOf(item.address))
  const leg = firstAnswer(runtime.dnsServers, (server) => {
    if (own.includes(server)) return lost(`В IP > DNS вписан ${server} — это сам роутер. Спрашивать себя бесполезно.`)
    if (!isDnsServer(server)) return lost(`Роутер спрашивает ${server}, а DNS-сервера там нет.`, 'internet', [step('router', `Роутер спрашивает у ${server}, где ${PLAN.siteName}.`)])
    return routerToInternet(world, dnsAt(server))
  })
  return leg ?? lost('Роутер не знает ни одного DNS-сервера, спросить адрес сайта ему не у кого.')
}

/** Устройство спрашивает адрес сайта у самого роутера: цепочка input, порт 53. */
function askRouter(world: World, id: HostId, server: string): Leg {
  const { config, runtime } = world
  const host = runtime.hosts[id]
  const who = WHO[id]
  if (!inCidr(server, `${host.address}/${host.prefix}`)) {
    const noGateway = gatewayTrouble(world, id)
    if (noGateway) return { hops: [], trouble: noGateway }
  }
  const hops = [step(id, `${who.name} спрашивает у роутера, где ${PLAN.siteName}.`)]
  const inIfaceId = host.serviceIfaceId ?? ''
  const question = newPacket(dnsAt(server), host.address ?? '', inIfaceId, '')
  const caught = applyDstNat(world, question, server)
  if (caught.rule && caught.packet.dst !== server) return { hops, trouble: hijackedBy(world, caught.rule, id) }
  const gate = runFilter(world, 'input', question)
  if (!gate.accepted && gate.rule) {
    const forHome = meantForHome(world, 'input', question)
    const forDns = (item: AnyRule) => item.action === 'accept' && portHit(item.dstPort || '0', 53) === true
    const fix =
      whyNotFired(world, { list: 'Filter Rules', chain: 'input', packet: question, winner: gate.rule, meant: (item) => forDns(item) || forHome(item) }) ??
      `IP > Firewall > Filter Rules > «+»: input, udp, Dst. Port 53, In. Interface ${ifaceName(config, inIfaceId)}, accept. Поставь выше #${config.filter.indexOf(gate.rule)}.`
    return { hops, trouble: blockedBy(world, gate.rule, `Firewall не пустил к роутеру вопрос ${who.of} про адрес сайта`, fix) }
  }
  if (!config.dns.allowRemoteRequests) {
    return { hops, trouble: stopAt('router', 'Роутер не отвечает на чужие вопросы DNS.', `Роутер молчит на вопрос, где ${PLAN.siteName}: отвечать другим устройствам ему не разрешено.`, 'IP > DNS: поставь галочку Allow Remote Requests.') }
  }
  const asked = routerAsksName(world)
  return { hops: [...hops, ...asked.hops], trouble: asked.trouble }
}

/** Узнаёт ли устройство адрес сайта по имени. */
export function askName(world: World, id: HostId): Leg {
  const { runtime } = world
  const host = runtime.hosts[id]
  const who = WHO[id]
  const router = routerIpOn(world, host.serviceIfaceId) ?? ''
  const advice = networkFix(world, id, `DNS Servers ${router}`)
  const own = liveAddresses(world).map((item) => ipOf(item.address))
  const wrong = (summary: string): Leg => ({ hops: [], trouble: stopAt(id, 'Адрес сайта спросить не у кого.', summary, advice) })
  const leg = firstAnswer(host.dns, (server) => {
    if (own.includes(server)) return askRouter(world, id, server)
    const neighbour = HOST_IDS.find((other) => runtime.hosts[other].address === server)
    if (neighbour) return wrong(`DNS-сервером у ${who.of} вписан ${server}, а это ${neighbour === id ? 'он сам' : WHO[neighbour].name.toLowerCase()}. Адреса сайтов там не знают.`)
    // redirect на 53-м порту: устройство спрашивает 8.8.8.8, а отвечает ему сам роутер.
    if (applyDstNat(world, newPacket(dnsAt(server), host.address ?? '', host.serviceIfaceId ?? '', ''), router).rule?.action === 'redirect') return askRouter(world, id, router)
    if (parseIp(server) === null || !isDnsServer(server)) return wrong(`DNS-сервером у ${who.of} вписан ${server}, а там никто не отвечает.`)
    return deviceToInternet(world, id, dnsAt(server))
  })
  return leg ?? wrong(`${who.name} не знает, у кого спросить адрес сайта: DNS-сервер не указан.`)
}
