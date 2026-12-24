import { addItem, findItem, nextId, updateItem } from '@/core/router/edit'
import type { DhcpNetwork } from '@/core/router/types'
import { networkOf, parseIp } from '@/shared/net/ip'
import { defineDialog } from '../../engine/define'
import { expected } from '../matcher'

type NetworkDraft = Omit<DhcpNetwork, 'id'>

/** Пусто или адреса через запятую. */
export const isIpList = (text: string): boolean => text.trim() === '' || text.split(',').every((piece) => parseIp(piece) !== null)

export const dhcpNetworkDialog = defineDialog<NetworkDraft>({
  id: 'dhcp-network',
  title: (draft, ctx, itemId) => (itemId === null ? 'New DHCP Network' : `DHCP Network <${findItem(ctx.config, 'dhcpNetworks', itemId)?.address ?? draft.address}>`),
  collection: 'dhcpNetworks',
  without: () => ['disable'],
  about: 'Памятка, которую устройство получает вместе с адресом: где шлюз и у кого спрашивать имена сайтов.',
  tabs: [
    {
      id: 'network',
      label: 'Network',
      fields: [
        { kind: 'text', key: 'address', label: 'Address', hint: 'Для какой сети эта памятка, с маской: 192.168.88.0/24.' },
        { kind: 'text', key: 'gateway', label: 'Gateway', hint: 'Адрес роутера в этой сети. Ошибёшься — адреса раздадутся, соседи будут видны, а интернета не будет ни у кого.' },
        { kind: 'closed', key: 'netmask', label: 'Netmask', hint: 'Обычно пусто: роутер берёт маску из поля Address.' },
        { kind: 'text', key: 'dnsServers', label: 'DNS Servers', hint: 'Кого устройства спрашивают, какой адрес у сайта. Обычно это сам роутер.' },
        { kind: 'closed', key: 'domain', label: 'Domain', hint: 'Имя локальной сети, например office.lan. Дома не нужно.' },
        { kind: 'closed', key: 'winsServers', label: 'WINS Servers', hint: 'Имена компьютеров для очень старых Windows.' },
        { kind: 'closed', key: 'nextServer', label: 'Next Server', hint: 'Откуда грузиться устройствам без диска.' },
      ],
    },
  ],
  create: () => ({ address: '', gateway: '', dnsServers: '', disabled: false, comment: '' }),
  load: (itemId, ctx) => {
    const network = findItem(ctx.config, 'dhcpNetworks', itemId)
    if (!network) return null
    const { id: _id, ...draft } = network
    return draft
  },
  validate: (draft) => {
    if (networkOf(draft.address) !== draft.address) return expected('Address', 'network address')
    if (draft.gateway !== '' && parseIp(draft.gateway) === null) return expected('Gateway', 'ip address')
    return isIpList(draft.dnsServers) ? null : expected('DNS Servers', 'ip address')
  },
  save: (draft, ctx, itemId) => {
    if (itemId !== null) return { config: updateItem(ctx.config, 'dhcpNetworks', itemId, draft), itemId }
    const id = nextId(ctx.config, 'dhcpNetworks', 'dhcp-net')
    return { config: addItem(ctx.config, 'dhcpNetworks', { ...draft, id }), itemId: id }
  },
})
