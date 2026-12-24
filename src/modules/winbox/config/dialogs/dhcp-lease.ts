import { addItem, findItem, nextId, updateItem } from '@/core/router/edit'
import type { DhcpLease } from '@/core/router/types'
import type { RuntimeLease } from '@/core/router/runtime'
import { parseIp } from '@/shared/net/ip'
import { defineDialog } from '../../engine/define'
import type { Ctx, Outcome } from '../../engine/types'
import { expected } from '../matcher'

/** Галочки, которые в тренажёре только видны: в модели роутера их нет. */
const FIXED = { blockAccess: false, alwaysBroadcast: false }

type LeaseDraft = Omit<DhcpLease, 'id'> & typeof FIXED

export const leaseById = (ctx: Ctx, id: string | null): RuntimeLease | undefined => ctx.runtime.leases.find((lease) => lease.id === id)

/** Временная аренда: роутер завёл её сам, в настройках её нет. */
const isDynamic = (ctx: Ctx, id: string | null) => leaseById(ctx, id)?.dynamic ?? false

/** То, чего нет в настройках: сервер по имени и сведения о том, кто сейчас держит адрес. */
export function leaseDetails(ctx: Ctx, lease: RuntimeLease) {
  const server = findItem(ctx.config, 'dhcpServers', lease.serverId)
  const active = lease.status === 'bound'
  return {
    server: lease.serverId === 'all' ? 'all' : (server?.name ?? 'unknown'),
    // Так представляется большинство устройств: единица (тип сети Ethernet) и MAC.
    clientId: active ? `1:${lease.mac.toLowerCase()}` : '',
    activeAddress: active ? lease.address : '',
    activeMac: active ? lease.mac : '',
    // Часов в тренажёре нет, поэтому срок всегда полный: аренду как будто только что продлили.
    expires: active ? ((server ?? ctx.config.dhcpServers[0])?.leaseTime ?? '') : '',
  }
}

/** Кнопка Make Static, одна и та же в диалоге и над списком. На постоянной записи ничего не меняет. */
export function makeStatic(ctx: Ctx, id: string | null): Outcome {
  const lease = leaseById(ctx, id)
  if (!lease?.dynamic) return ctx.config
  return addItem(ctx.config, 'leases', { id: nextId(ctx.config, 'leases', 'lease'), address: lease.address, mac: lease.mac, serverId: lease.serverId, disabled: false, comment: '' })
}

const isMac = (text: string) => /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i.test(text)

/** Что показать в сером поле про устройство; у новой записи показывать ещё нечего. */
const detail = (pick: (lease: RuntimeLease, ctx: Ctx) => string) => (_draft: LeaseDraft, ctx: Ctx, itemId: string | null) => {
  const lease = leaseById(ctx, itemId)
  return lease ? pick(lease, ctx) : ''
}

export const dhcpLeaseDialog = defineDialog<LeaseDraft>({
  id: 'dhcp-lease',
  title: (draft, ctx, itemId) => (itemId === null ? 'New DHCP Lease' : `DHCP Lease <${leaseById(ctx, itemId)?.address ?? draft.address}>`),
  collection: 'leases',
  about: 'Одна строка журнала: какой адрес какому устройству. Временную запись можно только посмотреть, постоянную — ещё и поправить.',
  winbox4: 'Кнопка Make Static стоит и здесь, и в полосе справа от списка.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'address', label: 'Address', hint: 'Адрес, который получит устройство. У постоянной записи его можно поменять на любой свободный из этой сети.' },
        { kind: 'text', key: 'mac', label: 'MAC Address', hint: 'Заводской номер сетевой карты. По нему роутер узнаёт устройство.' },
        { kind: 'info', key: 'clientId', label: 'Client ID', value: detail((lease, ctx) => leaseDetails(ctx, lease).clientId), hint: 'Как устройство само себя назвало. Обычно это тот же MAC с единицей впереди.' },
        {
          kind: 'select',
          key: 'serverId',
          label: 'Server',
          options: (ctx) => [{ value: 'all', label: 'all' }, ...ctx.config.dhcpServers.map((server) => ({ value: server.id, label: server.name }))],
          hint: 'На каком DHCP-сервере действует запись. all — на любом.',
        },
        { kind: 'closed', key: 'leaseTime', label: 'Lease Time', hint: 'Свой срок аренды для этого устройства. Пусто — такой же, как у сервера.' },
        { kind: 'check', key: 'blockAccess', label: 'Block Access', readOnly: true, hint: 'Не давать адрес этому устройству.' },
        { kind: 'check', key: 'alwaysBroadcast', label: 'Always Broadcast', readOnly: true, hint: 'Отвечать этому устройству на всю сеть, а не лично.' },
        { kind: 'closed', key: 'rateLimit', label: 'Rate Limit', hint: 'Ограничение скорости для этого устройства.' },
        { kind: 'closed', key: 'addressLists', label: 'Address Lists', hint: 'В какой список firewall добавить адрес, пока аренда жива.' },
        { kind: 'closed', key: 'dhcpOptions', label: 'DHCP Options', hint: 'Дополнительные сведения только для этого устройства.' },
      ],
    },
    {
      id: 'active',
      label: 'Active',
      fields: [
        { kind: 'info', key: 'activeAddress', label: 'Active Address', value: detail((lease, ctx) => leaseDetails(ctx, lease).activeAddress), hint: 'Адрес, с которым устройство работает прямо сейчас.' },
        { kind: 'info', key: 'activeMac', label: 'Active MAC Address', value: detail((lease, ctx) => leaseDetails(ctx, lease).activeMac), hint: 'MAC того, кто сейчас держит этот адрес.' },
        { kind: 'info', key: 'hostName', label: 'Active Host Name', value: detail((lease) => lease.hostName), hint: 'Имя, которое устройство сообщило о себе. Самый простой способ узнать, кто есть кто.' },
        { kind: 'info', key: 'expires', label: 'Expires After', value: detail((lease, ctx) => leaseDetails(ctx, lease).expires), hint: 'Сколько осталось до конца аренды.' },
      ],
    },
  ],
  create: () => ({ address: '', mac: '', serverId: 'all', disabled: false, comment: '', ...FIXED }),
  load: (itemId, ctx) => {
    const lease = leaseById(ctx, itemId)
    return lease ? { address: lease.address, mac: lease.mac, serverId: lease.serverId, disabled: lease.disabled, comment: lease.comment, ...FIXED } : null
  },
  locked: (itemId, ctx) => isDynamic(ctx, itemId),
  validate: (draft, ctx, itemId) => {
    if (parseIp(draft.address) === null) return expected('Address', 'ip address')
    if (!isMac(draft.mac)) return expected('MAC Address', 'MAC address')
    const taken = ctx.config.leases.some((lease) => lease.id !== itemId && lease.address === draft.address)
    return taken ? `Couldn't ${itemId === null ? 'add New DHCP Lease' : `change DHCP Lease <${draft.address}>`} - already have static lease with this IP address (6)` : null
  },
  save: ({ blockAccess: _block, alwaysBroadcast: _broadcast, ...draft }, ctx, itemId) => {
    if (itemId !== null) return { config: updateItem(ctx.config, 'leases', itemId, draft), itemId }
    const id = nextId(ctx.config, 'leases', 'lease')
    return { config: addItem(ctx.config, 'leases', { ...draft, id }), itemId: id }
  },
  buttons: [
    {
      id: 'make-static',
      label: 'Make Static',
      hint: 'Закрепить этот адрес за этим устройством навсегда.',
      run: { apply: (ctx, _draft, itemId) => makeStatic(ctx, itemId), close: true },
      enabled: (ctx, _draft, itemId) => isDynamic(ctx, itemId),
    },
  ],
  status: (draft, ctx, itemId) => {
    const lease = leaseById(ctx, itemId)
    return [draft.disabled ? 'disabled' : 'enabled', ...(lease ? [lease.status] : [])]
  },
})
