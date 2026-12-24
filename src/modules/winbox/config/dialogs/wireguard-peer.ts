import { addItem, findItem, updateItem } from '@/core/router/edit'
import type { WireguardPeer } from '@/core/router/types'
import { networkOf } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { expected } from '../matcher'
import { ifaceOptions } from '../options'
import { freeName, newId } from '../records'
import { peerCounters } from '../windows/wireguard'
import { isKey } from './wireguard'

type PeerDraft = Omit<WireguardPeer, 'id'>

const title = ({ config }: Ctx, itemId: string | null) => (itemId === null ? 'New Wireguard Peer' : `Wireguard Peer <${findItem(config, 'wireguardPeers', itemId)?.name ?? ''}>`)
const filled = (nets: string[]) => nets.map((net) => net.trim()).filter(Boolean)
const NEW = 'Поле появилось в новых v7.'

export const wireguardPeerDialog = defineDialog<PeerDraft>({
  id: 'wireguard-peer',
  title: (_draft, ctx, itemId) => title(ctx, itemId),
  collection: 'wireguardPeers',
  about: 'Peer — тот, кому можно войти в туннель. Одна запись — одно устройство: свой ключ и свой адрес. Украли ноутбук — выключи его запись, и остальные этого не заметят.',
  winbox4: 'Те же поля в меню WireGuard, вкладка Peers.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: `Чьё это устройство. На работу не влияет, но по нему ты через год найдёшь нужную запись. ${NEW}` },
        { kind: 'select', key: 'ifaceId', label: 'Interface', options: (ctx) => ifaceOptions(ctx, (iface) => iface.kind === 'wireguard'), hint: 'В какой туннель пускаем. Обычно он один.' },
        { kind: 'text', key: 'publicKey', label: 'Public Key', hint: 'Открытый ключ устройства, которое подключается. Не ключ роутера: свой у него уже есть.' },
        { kind: 'closed', key: 'privateKey', label: 'Private Key', hint: `Роутер умеет придумать ключ и за сотрудника, чтобы отдать ему готовые настройки. Надёжнее, когда закрытый ключ не покидает ноутбук. ${NEW}` },
        { kind: 'text', key: 'endpoint', label: 'Endpoint', optional: true, hint: 'Кому звонит сам роутер. Для сотрудника из дома оставь пустым: звонит он, и адрес у него каждый раз другой. Заполняют при связи двух офисов.' },
        { kind: 'text', key: 'endpointPort', label: 'Endpoint Port', optional: true, hint: 'Порт того, кому звонит роутер. Пусто вместе с Endpoint.' },
        { kind: 'multi', key: 'allowedAddress', label: 'Allowed Address', hint: `Какие адреса живут за этим ключом. Для одного ноутбука — один адрес с маской /32: ${PLAN.vpnClient}/32. По нему роутер и узнаёт, в чей туннель класть ответ.` },
        { kind: 'closed', key: 'presharedKey', label: 'Preshared Key', hint: 'Ещё один общий секрет поверх ключей. Можно не заполнять, а если заполнить, то одинаково с обеих сторон.' },
        { kind: 'text', key: 'keepalive', label: 'Persistent Keepalive', optional: true, hint: 'Раз в сколько секунд напоминать о себе. Нужен тому, кто сидит за чужим NAT, то есть ноутбуку, а не роутеру.' },
        { kind: 'closed', key: 'responder', label: 'Responder', hint: `Роутер только отвечает и сам никому не звонит. ${NEW}` },
        { kind: 'closed', key: 'clientAddress', label: 'Client Address', hint: `Адрес, который попадёт в готовые настройки для сотрудника. На сам туннель не влияет. ${NEW}` },
        { kind: 'closed', key: 'clientEndpoint', label: 'Client Endpoint', hint: `Белый адрес или имя роутера, тоже для готовых настроек сотрудника. ${NEW}` },
        { kind: 'divider', key: 'line-1' },
        { kind: 'info', key: 'rx', label: 'Rx', value: (_draft, ctx, itemId) => peerCounters(ctx, itemId).rx, hint: 'Сколько пришло от этого устройства.' },
        { kind: 'info', key: 'tx', label: 'Tx', value: (_draft, ctx, itemId) => peerCounters(ctx, itemId).tx, hint: 'Сколько ушло к нему. Растёт только Tx, а Rx стоит — тебе не отвечают.' },
        { kind: 'info', key: 'lastHandshake', label: 'Last Handshake', value: (_draft, ctx, itemId) => peerCounters(ctx, itemId).handshake, hint: 'Сколько прошло с последнего рукопожатия. 00:00:00 — его ещё не было ни разу.' },
      ],
    },
  ],
  create: (ctx) => ({ name: freeName(ctx.config.wireguardPeers, 'peer'), ifaceId: ifaceOptions(ctx, (iface) => iface.kind === 'wireguard')[0]?.value ?? '', publicKey: '', allowedAddress: [], endpoint: '', endpointPort: '', keepalive: '', disabled: false, comment: '' }),
  load: (itemId, { config }) => {
    const item = findItem(config, 'wireguardPeers', itemId)
    if (!item) return null
    const { id: _id, ...draft } = item
    return draft
  },
  validate: (draft, ctx, itemId) => {
    const what = `${itemId === null ? 'add' : 'change'} ${title(ctx, itemId)}`
    if (!draft.ifaceId) return `Couldn't ${what} - interface is required (6)`
    if (!isKey(draft.publicKey.trim())) return `Couldn't ${what} - invalid public key (6)`
    const nets = filled(draft.allowedAddress)
    if (nets.length === 0 || nets.some((net) => networkOf(net) === null)) return expected('Allowed Address', 'ip address')
    if (draft.endpointPort && !/^[0-9]{1,5}$/.test(draft.endpointPort)) return expected('Endpoint Port', 'integer')
    return null
  },
  save: (draft, { config }, itemId) => {
    // Адрес без маски роутер понимает как один адрес: /32.
    const peer = { ...draft, publicKey: draft.publicKey.trim(), allowedAddress: filled(draft.allowedAddress).map((net) => networkOf(net) ?? net) }
    if (itemId !== null) return { config: updateItem(config, 'wireguardPeers', itemId, peer), itemId }
    const id = newId(config, 'peer')
    return { config: addItem(config, 'wireguardPeers', { ...peer, id }), itemId: id }
  },
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
