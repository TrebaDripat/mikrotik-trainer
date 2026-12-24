import { MAC, PLAN } from '@/shared/net/plan'
import type { EtherIface, RouterConfig, WifiIface, WlanIface } from './types'

const ether = (n: number, linkUp: boolean): EtherIface => ({
  id: `ether${n}`,
  kind: 'ether',
  name: `ether${n}`,
  defaultName: `ether${n}`,
  mac: `4C:5E:0C:AA:BB:0${n}`,
  linkUp,
  disabled: false,
  comment: '',
})

const wlan = (n: number, band: string, frequency: string): WlanIface => ({
  id: `wlan${n}`,
  kind: 'wlan',
  name: `wlan${n}`,
  mac: `4C:5E:0C:AA:BB:0${n + 5}`,
  masterId: null,
  mode: 'station',
  band,
  channelWidth: '20MHz',
  frequency,
  ssid: 'MikroTik',
  securityProfileId: 'sec-profile:default',
  hideSsid: false,
  vlanMode: 'no tag',
  vlanId: 1,
  defaultForward: true,
  disabled: true,
  comment: '',
})

const wifi = (n: number, radio: '5ghz' | '2ghz'): WifiIface => ({
  id: `wifi${n}`,
  kind: 'wifi',
  name: `wifi${n}`,
  mac: `4C:5E:0C:AA:BB:0${n + 5}`,
  masterId: null,
  radio,
  configurationId: null,
  mode: null,
  ssid: null,
  country: null,
  hideSsid: null,
  channelId: null,
  securityId: null,
  datapathId: null,
  disabled: true,
  comment: '',
})

/**
 * Роутер после System > Reset Configuration с галочкой No Default Configuration.
 * Провода: ether1 - провайдер, ether2 - ноутбук, ether3 - камера, ether4 и ether5 пустые.
 */
export function createInitialConfig(): RouterConfig {
  return {
    identity: PLAN.identity,
    ifaces: [
      ether(1, true),
      ether(2, true),
      ether(3, true),
      ether(4, false),
      ether(5, false),
      wlan(1, '2GHz-B/G', '2412'),
      wlan(2, '5GHz-A', '5180'),
      wifi(1, '5ghz'),
      wifi(2, '2ghz'),
    ],
    bridgePorts: [],
    bridgeVlans: [],
    addresses: [],
    dhcpClients: [],
    dns: { servers: [], allowRemoteRequests: false },
    pools: [],
    dhcpServers: [],
    dhcpNetworks: [],
    leases: [],
    nat: [],
    filter: [],
    routes: [],
    securityProfiles: [
      {
        id: 'sec-profile:default',
        name: 'default',
        mode: 'none',
        authTypes: [],
        unicastCiphers: ['aes ccm'],
        groupCiphers: ['aes ccm'],
        wpaKey: '',
        wpa2Key: '',
        disabled: false,
        comment: '',
      },
    ],
    wifiConfigurations: [],
    wifiSecurities: [],
    wifiChannels: [],
    wifiDatapaths: [],
  }
}

/** MAC моста: RouterOS берёт его у первого добавленного порта, до этого он нулевой. */
export const BRIDGE_MAC = MAC.routerLan
