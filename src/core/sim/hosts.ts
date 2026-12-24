import { ifaceById, ifaceName } from '@/core/router/edit'
import { effectiveWifi } from '@/core/router/runtime'
import type { WifiIface, WlanIface } from '@/core/router/types'
import { inCidr, networkOf } from '@/shared/net/ip'
import { PLAN, type HostId } from '@/shared/net/plan'
import type { MapNodeId } from './types'
import { ipOf, isBridged, liveAddresses, type World } from './world'

/** Где пакет остановился и что с этим делать. */
export interface Trouble {
  node: MapNodeId
  note: string
  summary: string
  fix: string | null
}

/** Как называть устройство в разных падежах: кто, кого, кому, что переподключить. */
export const WHO: Record<HostId, { name: string; of: string; to: string; it: string }> = {
  laptop: { name: 'Ноутбук', of: 'ноутбука', to: 'ноутбуку', it: 'ноутбук' },
  camera: { name: 'Камера', of: 'камеры', to: 'камере', it: 'камеру' },
  phone: { name: 'Телефон', of: 'телефона', to: 'телефону', it: 'телефон' },
  guest: { name: 'Гость', of: 'гостя', to: 'гостю', it: 'телефон гостя' },
}

const wifiPath = (world: World) => (world.version === 'v6' ? 'Wireless > WiFi Interfaces' : 'WiFi > WiFi')

/** Почему в эфире нет сети, к которой устройство могло бы подключиться. */
function radioTrouble(world: World, id: HostId): Trouble {
  const { config, version } = world
  const v6 = version === 'v6'
  const path = wifiPath(world)
  const points = config.ifaces
    .filter((iface): iface is WlanIface | WifiIface => iface.kind === (v6 ? 'wlan' : 'wifi'))
    .filter((iface) => (iface.masterId !== null) === (id === 'guest'))
  const point = points.find((iface) => !iface.disabled) ?? points[0]
  const stop = (summary: string, fix: string): Trouble => ({ node: id, note: 'Подключиться не к чему.', summary, fix })
  if (!point) {
    return stop(
      'Гостевой сети ещё нет: гостю не к чему подключиться.',
      v6 ? `${path} > «+» > Virtual: SSID ${PLAN.guestSsid}, Master Interface wlan1.` : `${path} > «+»: Master Interface wifi1 и Configuration с SSID ${PLAN.guestSsid}.`,
    )
  }
  const { name } = point
  const { mode, ssid } = point.kind === 'wlan' ? point : effectiveWifi(config, point)
  const needed = v6 ? 'ap bridge' : 'ap'
  const master = point.masterId === null ? undefined : ifaceById(config, point.masterId)
  if (point.disabled && (mode !== needed || ssid === '')) {
    return stop(
      `Wi-Fi на ${name} ещё не настроен: ${WHO[id].to} не к чему подключиться.`,
      v6 ? `${path}, ${name}: Mode ap bridge, SSID, Security Profile с паролем, потом синяя галочка.` : `${path}, ${name}: выбери Configuration с SSID и паролем, потом нажми синюю галочку.`,
    )
  }
  if (point.disabled) return stop(`Интерфейс ${name} выключен, сети в эфире нет.`, `${path}: выдели ${name} и нажми синюю галочку.`)
  if (master?.disabled) return stop(`Гостевая сеть живёт на радио ${master.name}, а оно выключено.`, `${path}: выдели ${master.name} и нажми синюю галочку.`)
  if (mode !== needed) return stop(`${name} включён, но Mode у него ${mode}, а сеть раздаёт только ${needed}.`, `${path}, ${name}: Mode ${needed}.`)
  return stop(`${name} включён, но у сети нет имени: поле SSID пустое.`, `${path}, ${name}: впиши SSID.`)
}

/**
 * Адрес роутеру вписали без маски, и сеть сжалась до одного адреса: самая частая ошибка новичка.
 * Запросы устройства роутер ещё принимает, а ответы отдаёт не туда: своим он его не считает.
 */
export function isCutOff(world: World, id: HostId): boolean {
  const { address, problem, serviceIfaceId } = world.runtime.hosts[id]
  const own = liveAddresses(world).find((item) => item.ifaceId === serviceIfaceId)
  if (problem !== null || address === null || !own) return false
  return ipOf(own.address) !== address && !inCidr(address, own.address) && inCidr(address, `${ipOf(own.address)}/24`)
}

/** Адрес выдан, но не из той сети или совпал с адресом роутера. */
function misplaced(world: World, id: HostId): Trouble | null {
  const host = world.runtime.hosts[id]
  const [own] = liveAddresses(world).filter((item) => item.ifaceId === host.serviceIfaceId)
  if (host.address === null || !own) return null
  const taken = ipOf(own.address) === host.address
  if (!taken && inCidr(host.address, own.address)) return null
  const net = networkOf(own.address)
  if (isCutOff(world, id)) {
    const service = ifaceName(world.config, own.ifaceId)
    return {
      node: 'router',
      note: `Роутер считает чужим адрес ${host.address}.`,
      summary: `Маска у адреса роутера на ${service} слишком узкая: ${WHO[id].name.toLowerCase()} с адресом ${host.address} для него чужой.`,
      fix: `IP > Addresses, запись на ${service}: впиши адрес с маской, ${ipOf(own.address)}/24.`,
    }
  }
  return {
    node: 'router',
    note: `Роутер выдал адрес ${host.address}.`,
    summary: taken ? `Адрес ${host.address} занят самим роутером, отдавать его ${WHO[id].to} нельзя.` : `${WHO[id].name} получает ${host.address}, а сеть роутера здесь ${net}: друг друга они не увидят.`,
    fix: host.source === 'static-lease' ? `IP > DHCP Server > Leases: поставь ${WHO[id].to} свободный адрес из сети ${net}.` : `IP > Pool: в Addresses нужен диапазон из сети ${net}, без адреса роутера.`,
  }
}

/** Почему устройство осталось без рабочего адреса. null - адрес есть и он из своей сети. */
export function addressTrouble(world: World, id: HostId): Trouble | null {
  const { config, runtime, version } = world
  const host = runtime.hosts[id]
  const who = WHO[id]
  const { vlan } = host
  const port = ifaceName(config, host.portId ?? '')
  const service = ifaceName(config, host.serviceIfaceId ?? '')
  const wire = ifaceById(config, host.portId ?? '')?.kind === 'ether' ? 'Порт' : 'Интерфейс'
  const place = runtime.bridgePorts.find((item) => item.ifaceId === host.portId && !item.disabled)
  const bridge = ifaceById(config, place?.bridgeId ?? '')
  const bridgeName = bridge?.name ?? 'мост'
  const stop = (note: string, summary: string, fix: string): Trouble => ({ node: 'router', note, summary, fix })

  switch (host.problem) {
    case null:
      return misplaced(world, id)
    case 'no-access-point':
      return radioTrouble(world, id)
    case 'port-disabled':
      return stop(`${wire} ${port} выключен.`, `${wire} ${port} на роутере выключен: до ${who.of} роутер не достаёт.`, `Interfaces: выдели ${port} и нажми синюю галочку.`)
    case 'bridge-disabled':
      return bridge
        ? stop('Мост выключен.', `Мост ${bridge.name} выключен, и порты внутри него не работают.`, `Bridge > Bridge: выдели ${bridge.name} и нажми синюю галочку.`)
        : stop('Моста больше нет.', `${wire} ${port} вписан в мост, которого уже нет.`, 'Bridge > Bridge > «+»: создай мост, потом выбери его в строках на вкладке Ports.')
    case 'frames-rejected':
      return stop(`${wire} ${port} не принял кадр.`, `${wire} ${port} выбрасывает кадры ${who.of}: так настроено поле Frame Types.`, `Bridge > Ports, ${port} > вкладка VLAN: Frame Types — admit all.`)
    case 'port-not-tagged':
      return stop(`Мост не ждал метку ${vlan} на ${port}.`, `${port} шлёт кадры с меткой ${vlan}, но в Tagged его нет, и мост их выбрасывает.`, `Bridge > VLANs, строка с VLAN IDs ${vlan}: добавь ${port} в Tagged.`)
    case 'replies-tagged':
      return stop(`${port} отдаёт ответы с меткой ${vlan}.`, `${wire} ${port} стоит в Tagged для VLAN ${vlan}: ответы уходят с меткой, и обычное устройство их не понимает.`, `Bridge > VLANs, строка с VLAN IDs ${vlan}: перенеси ${port} из Tagged в Untagged.`)
    case 'bridge-rejects':
      return stop(`${bridgeName} не пустил кадр к роутеру.`, `Кадры ${who.of} дошли до моста, но самому роутеру он их не отдаёт: Frame Types на мосту пускает только кадры с меткой.`, `Bridge > Bridge, ${bridgeName} > вкладка VLAN: Frame Types — admit all.`)
    case 'bridge-not-tagged': {
      const row = config.bridgeVlans.some((item) => !item.disabled && item.vlanIds.split(',').map((text) => text.trim()).includes(String(vlan)))
      const self = version === 'v7' ? ' В 7.16 и новее роутер обычно вписывает его сам.' : ''
      return stop(
        `Кадр VLAN ${vlan} не попал к процессору роутера.`,
        `Кадры ${who.of} дошли до моста, но не до самого роутера: моста нет в Tagged для VLAN ${vlan}.`,
        (row ? `Bridge > VLANs, строка с VLAN IDs ${vlan}: добавь ${bridgeName} в Tagged.` : `Bridge > VLANs > «+»: VLAN IDs ${vlan}, Tagged — ${bridgeName}.`) + self,
      )
    }
    case 'no-vlan-interface': {
      if (id === 'guest') return stop(`Для VLAN ${vlan} у роутера нет интерфейса.`, `Кадры ${who.of} идут с меткой VLAN ${vlan}, а интерфейса для неё у роутера нет.`, `Interfaces > «+» > VLAN: VLAN ID ${vlan}, Interface ${bridgeName}.`)
      // Ноутбуку, камере и телефону место в основной сети: значит, метку им поставили по ошибке.
      const back = place?.dynamic ? 'WiFi > Datapath: в профиле этой сети очисти VLAN ID.' : `Bridge > Ports, ${port} > вкладка VLAN: верни PVID ${bridge?.kind === 'bridge' ? bridge.pvid : 1}.`
      return stop(`${port} отправил кадр во VLAN ${vlan}.`, `${wire} ${port} отправляет ${who.it} во VLAN ${vlan}, а там у роутера никого нет.`, back)
    }
    case 'service-disabled':
      return stop(`${service} выключен.`, `Интерфейс ${service} выключен, во VLAN ${vlan} никто не отвечает.`, `Interfaces: выдели ${service} и нажми синюю галочку.`)
    case 'no-address':
      return host.serviceIfaceId === host.portId ? outsideBridge(world, id, `${wire} ${port}`) : noAddressOn(world, id, service)
    case 'no-dhcp-server': {
      const off = config.dhcpServers.some((server) => server.disabled && server.ifaceId === host.serviceIfaceId)
      const stray = config.dhcpServers.find((server) => !server.disabled && isBridged(world, server.ifaceId))
      if (off) return stop('DHCP-сервер выключен.', `DHCP-сервер на ${service} выключен, адреса никто не раздаёт.`, 'IP > DHCP Server > DHCP: выдели сервер и нажми синюю галочку.')
      if (stray) {
        const wrong = ifaceName(config, stray.ifaceId)
        return stop(`На ${service} DHCP-сервера нет.`, `DHCP-сервер стоит на ${wrong}, а это порт внутри моста: там он не работает.`, `IP > DHCP Server > DHCP, ${stray.name}: Interface — ${service}.`)
      }
      return stop(`На ${service} DHCP-сервера нет.`, `Адреса на ${service} никто не раздаёт: DHCP-сервера там нет.`, `IP > DHCP Server: нажми DHCP Setup и выбери ${service}.`)
    }
    case 'pool-empty': {
      const server = config.dhcpServers.find((item) => !item.disabled && item.ifaceId === host.serviceIfaceId)
      return server?.poolId === 'static-only'
        ? stop('Адреса только по списку.', `Сервер раздаёт адреса только по списку Leases, а ${who.of} в нём нет.`, `IP > DHCP Server > DHCP, ${server.name}: выбери Address Pool вместо static-only.`)
        : stop('Свободных адресов нет.', `В пуле не осталось свободных адресов, ${who.to} ничего не досталось.`, `IP > Pool: расширь Addresses, например ${id === 'guest' ? PLAN.guestPool : PLAN.lanPool}.`)
    }
  }
}

/** Интерфейс, к которому подключено устройство, живёт сам по себе: ни моста, ни адреса. */
function outsideBridge(world: World, id: HostId, wire: string): Trouble {
  const { config, runtime } = world
  const { portId } = runtime.hosts[id]
  const port = ifaceName(config, portId ?? '')
  const bridge = config.ifaces.find((iface) => iface.kind === 'bridge')
  const off = config.bridgePorts.some((item) => item.ifaceId === portId && item.disabled)
  const wifi = ifaceById(config, portId ?? '')?.kind === 'wifi'
  const stop = (summary: string, fix: string): Trouble => ({ node: 'router', note: `${wire} не в мосту.`, summary, fix })
  if (!bridge) return stop(`${wire} без моста и без адреса: ${WHO[id].to} никто не отвечает.`, `Bridge > Bridge > «+»: создай мост, потом добавь в него ${port} на вкладке Ports.`)
  const summary = `${wire} не в мосту, поэтому ${WHO[id].to} никто не отвечает.`
  if (off) return stop(summary, `Bridge > Ports: строка ${port} выключена. Выдели её и нажми синюю галочку.`)
  return stop(summary, wifi ? `WiFi > Datapath: в профиле этой сети выбери Bridge ${bridge.name}.` : `Bridge > Ports > «+»: Interface ${port}, Bridge ${bridge.name}.`)
}

/** Мост или VLAN на месте, но у роутера на нём нет IP. */
function noAddressOn(world: World, id: HostId, service: string): Trouble {
  const { config, runtime } = world
  const { serviceIfaceId } = runtime.hosts[id]
  const stop = (summary: string, fix: string): Trouble => ({ node: 'router', note: `У роутера нет адреса на ${service}.`, summary, fix })
  if (config.addresses.some((item) => item.disabled && item.ifaceId === serviceIfaceId)) return stop(`Адрес роутера на ${service} выключен.`, 'IP > Addresses: выдели его и нажми синюю галочку.')
  const stray = config.addresses.find((item) => !item.disabled && isBridged(world, item.ifaceId))
  if (stray) {
    return stop(`Адрес ${stray.address} стоит на ${ifaceName(config, stray.ifaceId)}, а это порт внутри моста. Нужен сам ${service}.`, `IP > Addresses, ${stray.address}: Interface — ${service}.`)
  }
  const wanted = ifaceById(config, serviceIfaceId ?? '')?.kind === 'vlan' ? PLAN.guestAddress : PLAN.lanAddress
  return stop(`У роутера нет своего адреса на ${service}: в этой сети он никому не отвечает.`, `IP > Addresses > «+»: Address ${wanted}, Interface ${service}.`)
}

/** Совет поправить запись в Networks. Устройство узнает о новых настройках, только когда обновит аренду. */
export function networkFix(world: World, id: HostId, setting: string): string {
  const { config, runtime } = world
  const { address, prefix } = runtime.hosts[id]
  const record = config.dhcpNetworks.find((item) => !item.disabled && inCidr(address ?? '', item.address))
  const where = record ? `, запись ${record.address}: ` : ` > «+»: Address ${networkOf(`${address}/${prefix}`)}, `
  return `IP > DHCP Server > Networks${where}${setting}. Потом переподключи ${WHO[id].it}.`
}

/** Знает ли устройство, через кого отправлять пакеты в другие сети. */
export function gatewayTrouble(world: World, id: HostId): Trouble | null {
  const host = world.runtime.hosts[id]
  const own = liveAddresses(world).filter((item) => item.ifaceId === host.serviceIfaceId)
  const right = own.find((item) => inCidr(host.address ?? '', item.address)) ?? own[0]
  const gateway = host.gateway.split(',')[0]?.trim() ?? ''
  const near = inCidr(gateway, `${host.address}/${host.prefix}`)
  if (near && own.some((item) => ipOf(item.address) === gateway)) return null
  const { name, of } = WHO[id]
  const router = right ? ipOf(right.address) : ''
  if (gateway === '') {
    return { node: id, note: 'Шлюз не указан.', summary: `${name} не знает, через кого отправлять пакеты наружу: шлюз не указан.`, fix: networkFix(world, id, `Gateway ${router}`) }
  }
  if (gateway === router && right) {
    return { node: id, note: `Маска /${host.prefix} слишком узкая.`, summary: `Маска у ${of} /${host.prefix}: по ней шлюз ${gateway} оказался в чужой сети.`, fix: networkFix(world, id, `Address ${networkOf(right.address)}`) }
  }
  return { node: id, note: `Шлюзом вписан ${gateway}.`, summary: `Шлюзом у ${of} вписан ${gateway}, а роутер — это ${router}. Пакет уходит не туда.`, fix: networkFix(world, id, `Gateway ${router}`) }
}

/** Сеть без пароля: пакеты по ней ходят, но проверку она не проходит. */
export function openWifiTrouble(world: World, id: HostId): Trouble | null {
  const { config, runtime, version } = world
  const host = runtime.hosts[id]
  if (!host.openWifi) return null
  const name = ifaceName(config, host.portId ?? '')
  const profile = config.securityProfiles.find((item) => !item.disabled && item.mode !== 'none' && item.authTypes.length > 0)
  const security = config.wifiSecurities.find((item) => !item.disabled && item.authTypes.length > 0)
  const fix =
    version === 'v6'
      ? profile
        ? `${wifiPath(world)}, ${name}: Security Profile — ${profile.name}.`
        : `Wireless > Security Profiles > «+»: WPA2 PSK и пароль. Потом выбери этот профиль в ${name}.`
      : security
        ? `WiFi > Configuration: в профиле сети ${name} выбери Security ${security.name}.`
        : `WiFi > Security > «+»: WPA2 PSK и Passphrase. Потом выбери этот профиль в Configuration сети ${name}.`
  return { node: id, note: 'Подключение без пароля.', summary: `Сеть на ${name} открыта: пароля нет, подключится любой, кто рядом.`, fix }
}
