import { ifaceName } from '@/core/router/edit'
import type { WireguardIface } from '@/core/router/types'
import { wireguardTrouble } from '@/core/sim/extra/vpn-camera'
import { PLAN } from '@/shared/net/plan'
import type { Ctx, WindowDef } from '../../engine/types'
import { hidden } from '../wifi-common'

const NEVER = { rx: '0 B', tx: '0 B', handshake: '00:00:00' }

/** Счётчики записи. Ноутбук Марины звонит постоянно, поэтому ожили настройки - ожили и числа. */
export function peerCounters(ctx: Ctx, itemId: string | null) {
  const peer = ctx.config.wireguardPeers.find((item) => item.id === itemId)
  const connected = peer !== undefined && !peer.disabled && peer.publicKey === PLAN.workerPublicKey && wireguardTrouble(ctx) === null
  return connected ? { rx: '14.2 KiB', tx: '96.8 KiB', handshake: '00:00:27' } : NEVER
}

export const wireguardWindow: WindowDef = {
  id: 'wireguard',
  title: 'WireGuard',
  size: { w: 790, h: 300 },
  versions: ['v7'],
  about: 'WireGuard — простой и быстрый VPN. На вкладке WireGuard — конец туннеля на этом роутере, на вкладке Peers — те, кому можно в него войти.',
  diff: 'В v6 WireGuard нет. Там сотрудников пускают через PPP: L2TP вместе с IPsec.',
  winbox4: 'Тот же пункт WireGuard. Вместо синего плюса — кнопка New.',
  tabs: [
    {
      id: 'wireguard',
      label: 'WireGuard',
      list: {
        collection: 'ifaces',
        add: { dialog: 'wireguard' },
        open: (rowId) => ({ dialog: 'wireguard', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 90 },
          { id: 'type', label: 'Type', width: 74 },
          { id: 'mtu', label: 'MTU', width: 40, align: 'right' },
          { id: 'actualMtu', label: 'Actual MTU', width: 74, align: 'right' },
          { id: 'listenPort', label: 'Listen Port', width: 72, align: 'right' },
          { id: 'privateKey', label: 'Private Key', width: 80 },
          { id: 'publicKey', label: 'Public Key', width: 296 },
        ],
        rows: ({ config }) =>
          config.ifaces
            .filter((iface): iface is WireguardIface => iface.kind === 'wireguard')
            .map((iface) => ({
              id: iface.id,
              flags: iface.disabled ? 'X' : 'R',
              comment: iface.comment,
              disabled: iface.disabled,
              icon: 'row-plain',
              cells: { name: iface.name, type: 'WireGuard', mtu: String(iface.mtu), actualMtu: String(iface.mtu), listenPort: iface.listenPort, privateKey: hidden('key'), publicKey: iface.publicKey },
            })),
        empty: 'Пока пусто: туннелей нет. Первый создаёт синий плюс.',
      },
    },
    {
      id: 'peers',
      label: 'Peers',
      list: {
        collection: 'wireguardPeers',
        add: { dialog: 'wireguard-peer' },
        open: (rowId) => ({ dialog: 'wireguard-peer', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 70 },
          { id: 'iface', label: 'Interface', width: 80 },
          { id: 'publicKey', label: 'Public Key', width: 112 },
          { id: 'endpoint', label: 'Endpoint', width: 64 },
          { id: 'endpointPort', label: 'Endpoint Port', width: 82 },
          { id: 'allowedAddress', label: 'Allowed Address', width: 98 },
          { id: 'rx', label: 'Rx', width: 58, align: 'right' },
          { id: 'tx', label: 'Tx', width: 58, align: 'right' },
          { id: 'handshake', label: 'Last Handshake', width: 96, align: 'right' },
        ],
        rows: (ctx) =>
          ctx.config.wireguardPeers.map((peer) => {
            const lost = !ctx.config.ifaces.some((iface) => iface.id === peer.ifaceId)
            const { rx, tx, handshake } = peerCounters(ctx, peer.id)
            return {
              id: peer.id,
              flags: peer.disabled ? 'X' : '',
              comment: peer.comment,
              disabled: peer.disabled,
              invalid: lost && !peer.disabled,
              icon: 'row-plain',
              cells: { name: peer.name, iface: ifaceName(ctx.config, peer.ifaceId), publicKey: peer.publicKey, endpoint: peer.endpoint, endpointPort: peer.endpointPort, allowedAddress: peer.allowedAddress.join(', '), rx, tx, handshake },
            }
          }),
        empty: 'Пока пусто: войти в туннель никому нельзя.',
      },
    },
  ],
}
