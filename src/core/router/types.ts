/**
 * Виртуальный роутер. Одна модель данных на всё приложение: окна WinBox её меняют,
 * мини-схема и проверочные пакеты по ней решают, дойдёт пакет или нет.
 *
 * Ссылки между записями хранятся по id, а не по имени: интерфейс можно переименовать,
 * и всё, что на него ссылалось, продолжит работать, как в настоящем RouterOS.
 */
export type RosVersion = 'v6' | 'v7'

export interface Item {
  id: string
  disabled: boolean
  comment: string
}

export type FrameTypes = 'admit all' | 'admit only VLAN tagged' | 'admit only untagged and priority tagged'

export interface EtherIface extends Item {
  kind: 'ether'
  name: string
  defaultName: string
  mac: string
  /** Воткнут ли кабель и жив ли сосед: флаг R в списке. */
  linkUp: boolean
}

export interface BridgeIface extends Item {
  kind: 'bridge'
  name: string
  mac: string
  protocolMode: 'none' | 'STP' | 'RSTP' | 'MSTP'
  vlanFiltering: boolean
  pvid: number
  frameTypes: FrameTypes
  ingressFiltering: boolean
}

export interface VlanIface extends Item {
  kind: 'vlan'
  name: string
  mac: string
  vlanId: number
  /** Поле Interface в диалоге VLAN: на чём он висит. */
  parentId: string
}

/** Wi-Fi старого драйвера: меню Wireless, RouterOS v6. */
export interface WlanIface extends Item {
  kind: 'wlan'
  name: string
  mac: string
  /** null - физическое радио, иначе виртуальная точка на этом радио. */
  masterId: string | null
  mode: 'ap bridge' | 'bridge' | 'station' | 'station bridge' | 'station pseudobridge' | 'wds slave'
  band: string
  channelWidth: string
  frequency: string
  ssid: string
  securityProfileId: string
  hideSsid: boolean
  vlanMode: 'no tag' | 'use tag' | 'use service tag'
  vlanId: number
  defaultForward: boolean
}

export type WifiMode = 'ap' | 'station' | 'station bridge' | 'station pseudobridge'

/** null означает «поле не открыто»: значение берётся из профиля или умолчания. */
export interface WifiSettings {
  mode: WifiMode | null
  ssid: string | null
  country: string | null
  hideSsid: boolean | null
  channelId: string | null
  securityId: string | null
  datapathId: string | null
}

/** Wi-Fi нового драйвера: меню WiFi, RouterOS v7 с пакетом wifi-qcom. */
export interface WifiIface extends Item, WifiSettings {
  kind: 'wifi'
  name: string
  mac: string
  masterId: string | null
  radio: '5ghz' | '2ghz'
  configurationId: string | null
}

/** Туннель WireGuard: только RouterOS v7. Своего MAC у него нет. */
export interface WireguardIface extends Item {
  kind: 'wireguard'
  name: string
  mac: ''
  mtu: number
  listenPort: string
  /** Пустой закрытый ключ роутер создаёт сам, открытый считает по нему. */
  privateKey: string
  publicKey: string
}

export type Iface = EtherIface | BridgeIface | VlanIface | WlanIface | WifiIface | WireguardIface

export interface BridgePort extends Item {
  ifaceId: string
  bridgeId: string
  pvid: number
  frameTypes: FrameTypes
  ingressFiltering: boolean
}

export interface BridgeVlan extends Item {
  bridgeId: string
  /** Как в поле VLAN IDs: «20», «10,20» или «10-12». */
  vlanIds: string
  /** id интерфейсов; id самого моста здесь тоже допустим и обычно нужен. */
  tagged: string[]
  untagged: string[]
}

export interface IpAddress extends Item {
  /** С маской: 192.168.88.1/24 */
  address: string
  network: string
  ifaceId: string
}

export interface DhcpClient extends Item {
  ifaceId: string
  usePeerDns: boolean
  usePeerNtp: boolean
  addDefaultRoute: 'yes' | 'no' | 'special-classless'
}

export interface DnsSettings {
  servers: string[]
  allowRemoteRequests: boolean
}

export interface IpPool extends Item {
  name: string
  ranges: string
}

export interface DhcpServer extends Item {
  name: string
  ifaceId: string
  leaseTime: string
  /** id пула или 'static-only'. */
  poolId: string
}

export interface DhcpNetwork extends Item {
  address: string
  gateway: string
  dnsServers: string
}

/** Только постоянные привязки. Динамические аренды вычисляет buildRuntime. */
export interface DhcpLease extends Item {
  address: string
  mac: string
  /** id сервера или 'all'. */
  serverId: string
}

export type ConnectionState = 'invalid' | 'established' | 'related' | 'new' | 'untracked'

/** Общие поля вкладки General у правил NAT и Filter. Пустая строка - поле не открыто. */
export interface RuleMatcher {
  chain: string
  srcAddress: string
  dstAddress: string
  protocol: '' | 'icmp' | 'tcp' | 'udp' | 'gre' | 'ipsec-esp'
  srcPort: string
  dstPort: string
  /** id интерфейсов */
  inIfaceId: string
  outIfaceId: string
  /** Поля, у которых включён квадратик «!» (НЕ). */
  not: string[]
}

export type NatAction = 'accept' | 'masquerade' | 'src-nat' | 'dst-nat' | 'redirect' | 'netmap'

export interface NatRule extends Item, RuleMatcher {
  action: NatAction
  toAddresses: string
  toPorts: string
  log: boolean
  logPrefix: string
}

export type FilterAction = 'accept' | 'drop' | 'reject' | 'log' | 'fasttrack connection'

export interface FilterRule extends Item, RuleMatcher {
  connectionState: ConnectionState[]
  connectionNatState: ('srcnat' | 'dstnat')[]
  /** Вкладка Advanced, IPsec Policy: пакет пришёл внутри IPsec или без него. Нет поля - не открыто. */
  ipsecPolicy?: '' | 'in ipsec' | 'in none' | 'out ipsec' | 'out none'
  action: FilterAction
  log: boolean
  logPrefix: string
}

export interface StaticRoute extends Item {
  dstAddress: string
  gateway: string
  distance: number
  checkGateway: '' | 'arp' | 'ping'
}

export type WlanAuth = 'WPA PSK' | 'WPA2 PSK' | 'WPA EAP' | 'WPA2 EAP'
export type Cipher = 'aes ccm' | 'tkip'

export interface SecurityProfile extends Item {
  name: string
  mode: 'none' | 'dynamic keys' | 'static keys optional' | 'static keys required'
  authTypes: WlanAuth[]
  unicastCiphers: Cipher[]
  groupCiphers: Cipher[]
  wpaKey: string
  wpa2Key: string
}

export type WifiAuth = 'WPA PSK' | 'WPA2 PSK' | 'WPA EAP' | 'WPA2 EAP' | 'WPA3 PSK' | 'OWE' | 'WPA3 EAP' | 'WPA3 EAP 192'

export interface WifiConfiguration extends Item, WifiSettings {
  name: string
}

export interface WifiSecurity extends Item {
  name: string
  authTypes: WifiAuth[]
  passphrase: string
}

export interface WifiChannel extends Item {
  name: string
  frequency: string
  band: string
  width: string
  skipDfs: '' | 'disabled' | '10min CAC' | 'all'
}

export interface WifiDatapath extends Item {
  name: string
  bridgeId: string | null
  vlanId: number | null
  clientIsolation: boolean
}

// ---------- кто и откуда может войти в роутер ----------

/** System > Users */
export interface RouterUser extends Item {
  name: string
  group: '' | 'full' | 'read' | 'write'
  password: string
  /** Откуда можно войти: пусто - отовсюду. */
  allowedAddress: string[]
}

export type ServiceName = 'api' | 'api-ssl' | 'ftp' | 'ssh' | 'telnet' | 'winbox' | 'www' | 'www-ssl'

/** IP > Services. Список постоянный: службу можно выключить или сузить, но не удалить. */
export interface IpService extends Item {
  name: ServiceName
  port: string
  /** Пусто - отовсюду. */
  availableFrom: string[]
}

/** Interfaces > Interface List > Lists. Встроенные all, none, dynamic и static здесь не хранятся. */
export interface IfaceList extends Item {
  name: string
}

export interface IfaceListMember extends Item {
  listId: string
  ifaceId: string
}

/** Имя встроенного списка или id своего. */
export type ListRef = 'all' | 'none' | 'dynamic' | 'static' | (string & {})

/** Вход мимо IP: Tools > MAC Server и IP > Neighbors > Discovery Settings. */
export interface MacAccess {
  macTelnet: ListRef
  macWinbox: ListRef
  macPing: boolean
  /** На каких интерфейсах роутер рассказывает соседям своё имя, модель и версию. */
  discovery: ListRef
}

// ---------- скорость ----------

/** Queues > Simple Queues. Скорость пишут как в WinBox: 10M, 512k; пусто - unlimited. */
export interface SimpleQueue extends Item {
  name: string
  /** Адрес, сеть или id интерфейса. */
  target: string
  /** Target Upload: сколько отправляет сам Target. */
  uploadLimit: string
  /** Target Download: сколько Target получает. */
  downloadLimit: string
}

// ---------- VPN ----------

export interface WireguardPeer extends Item {
  name: string
  ifaceId: string
  publicKey: string
  allowedAddress: string[]
  endpoint: string
  endpointPort: string
  keepalive: string
}

/** PPP > Secrets: логины для L2TP и остальных. */
export interface PppSecret extends Item {
  name: string
  password: string
  service: 'any' | 'async' | 'l2tp' | 'ovpn' | 'pppoe' | 'pptp' | 'sstp'
  profile: 'default' | 'default-encryption'
  localAddress: string
  remoteAddress: string
}

/** PPP > кнопка L2TP Server. */
export interface L2tpServer {
  enabled: boolean
  defaultProfile: 'default' | 'default-encryption'
  authentication: ('mschap2' | 'mschap1' | 'chap' | 'pap')[]
  useIpsec: 'no' | 'yes' | 'required'
  ipsecSecret: string
}

// ---------- уход за роутером ----------

export interface RouterFile extends Item {
  name: string
  type: 'backup' | 'script' | 'package' | 'directory' | 'disk' | 'file'
  size: string
  created: string
  /** Копия без пароля лежит в файле открытым текстом. */
  encrypted?: boolean
}

/** System > SNTP Client в v6 и NTP Client в v7. */
export interface NtpSettings {
  enabled: boolean
  /** v7 - NTP Servers, v6 - Server DNS Names или Primary NTP Server. */
  servers: string[]
}

export interface ClockSettings {
  autodetect: boolean
  timeZone: string
}

/** Что с версиями. Номера версий для показа лежат рядом с окнами. */
export interface Firmware {
  /** RouterOS: старая, скачана и ждёт перезагрузки, свежая. */
  system: 'old' | 'downloaded' | 'new'
  /** Загрузчик RouterBOOT: его обновляют отдельной кнопкой и второй перезагрузкой. */
  boot: 'old' | 'staged' | 'new'
}

export interface RouterConfig {
  identity: string
  ifaces: Iface[]
  bridgePorts: BridgePort[]
  bridgeVlans: BridgeVlan[]
  addresses: IpAddress[]
  dhcpClients: DhcpClient[]
  dns: DnsSettings
  pools: IpPool[]
  dhcpServers: DhcpServer[]
  dhcpNetworks: DhcpNetwork[]
  leases: DhcpLease[]
  nat: NatRule[]
  filter: FilterRule[]
  routes: StaticRoute[]
  securityProfiles: SecurityProfile[]
  wifiConfigurations: WifiConfiguration[]
  wifiSecurities: WifiSecurity[]
  wifiChannels: WifiChannel[]
  wifiDatapaths: WifiDatapath[]
  users: RouterUser[]
  services: IpService[]
  ifaceLists: IfaceList[]
  ifaceListMembers: IfaceListMember[]
  macAccess: MacAccess
  queues: SimpleQueue[]
  wireguardPeers: WireguardPeer[]
  pppSecrets: PppSecret[]
  l2tpServer: L2tpServer
  files: RouterFile[]
  ntp: NtpSettings
  clock: ClockSettings
  firmware: Firmware
}

/** Разделы, которые являются списками записей с id. */
export type CollectionKey = {
  [K in keyof RouterConfig]: RouterConfig[K] extends Item[] ? K : never
}[keyof RouterConfig]

export type ItemOf<K extends CollectionKey> = RouterConfig[K][number]
