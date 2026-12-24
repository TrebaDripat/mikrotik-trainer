/**
 * Учебная сеть. Одни и те же адреса, имена и пароли во всех модулях:
 * то, что ученик видел в анимации, он потом встречает в WinBox и на мини-схеме.
 * Внешние адреса взяты из диапазонов, отведённых под документацию (RFC 5737).
 */
export const PLAN = {
  identity: 'MikroTik',
  wanName: 'ether1-wan',
  wanAddress: '203.0.113.10',
  wanPrefix: 24,
  ispGateway: '203.0.113.1',
  ispDns: '203.0.113.53',
  publicDns: '8.8.8.8',
  siteName: 'site.example',
  siteAddress: '198.51.100.20',
  outsideAddress: '198.51.100.77',

  bridgeName: 'bridge-lan',
  lanAddress: '192.168.88.1/24',
  lanGateway: '192.168.88.1',
  lanNetwork: '192.168.88.0/24',
  lanPool: '192.168.88.100-192.168.88.254',
  laptopAddress: '192.168.88.254',
  cameraAddress: '192.168.88.50',

  forwardOuterPort: '8080',
  forwardInnerPort: '80',

  ssid: 'Home-WiFi',
  wifiPassword: 'HomeNet2026',
  guestSsid: 'Guest-WiFi',
  guestPassword: 'GuestNet2026',

  guestVlan: 20,
  guestVlanName: 'vlan20-guest',
  guestAddress: '192.168.20.1/24',
  guestGateway: '192.168.20.1',
  guestNetwork: '192.168.20.0/24',
  guestPool: '192.168.20.2-192.168.20.254',
} as const

export const MAC = {
  laptop: 'A4:5E:60:11:22:33',
  camera: 'B8:27:EB:44:55:66',
  phone: 'F0:18:98:77:88:99',
  guest: 'DC:A6:32:0A:0B:0C',
  routerWan: '4C:5E:0C:AA:BB:01',
  routerLan: '4C:5E:0C:AA:BB:02',
  isp: '00:1B:54:C0:DE:01',
  broadcast: 'FF:FF:FF:FF:FF:FF',
} as const

export type HostId = 'laptop' | 'camera' | 'phone' | 'guest'

export interface HostInfo {
  id: HostId
  /** Как называем в русском тексте. */
  name: string
  /** Имя, которое устройство сообщает DHCP-серверу. */
  hostName: string
  mac: string
  link: 'cable' | 'wifi'
}

export const HOSTS: Record<HostId, HostInfo> = {
  laptop: { id: 'laptop', name: 'Ноутбук', hostName: 'LAPTOP', mac: MAC.laptop, link: 'cable' },
  camera: { id: 'camera', name: 'Камера', hostName: 'IPCAM', mac: MAC.camera, link: 'cable' },
  phone: { id: 'phone', name: 'Телефон', hostName: 'PHONE', mac: MAC.phone, link: 'wifi' },
  guest: { id: 'guest', name: 'Гость', hostName: 'GUEST-PHONE', mac: MAC.guest, link: 'wifi' },
}

export const HOST_IDS: HostId[] = ['laptop', 'camera', 'phone', 'guest']
