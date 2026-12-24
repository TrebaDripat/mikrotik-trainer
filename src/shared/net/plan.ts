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

  /** Свой пользователь вместо admin. */
  adminName: 'netadmin',
  adminPassword: 'Rack-Lamp-7-Blue',
  /** Список интерфейсов, с которых роутер пускает к себе. */
  lanList: 'LAN',

  guestQueue: 'guests',
  guestSpeed: '10M',

  /** Туннель: своя маленькая сеть, не пересекается ни с офисом, ни с гостями. */
  vpnAddress: '10.8.0.1/24',
  vpnGateway: '10.8.0.1',
  vpnNetwork: '10.8.0.0/24',
  vpnClient: '10.8.0.2',
  wireguardName: 'wireguard1',
  wireguardPort: '13231',
  /** Открытые ключи учебные: настоящие создаёт сам роутер и приложение на ноутбуке сотрудника. */
  routerPublicKey: 'uP3Rk8vZ1mQxT6nB0cYwL5sHdJ2fGaE9oViN4tKzXgM=',
  workerPublicKey: 'hN7cXq2LbV9rYwZ4tKmP0sJdG6fEaU1oTiB8nRvMzQk=',
  vpnUser: 'marina',
  vpnPassword: 'Tunnel-To-Work-42',
  ipsecSecret: 'Office-Door-Key-2026',

  backupName: 'office-copy',
  backupPassword: 'Copy-Lock-2026',
  ntpServer: 'pool.ntp.org',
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
