import { addItem, findItem, nextId, updateItem } from '@/core/router/edit'
import type { DhcpServer, RosVersion } from '@/core/router/types'
import type { RuntimeAddress } from '@/core/router/runtime'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { expected } from '../matcher'
import { ifaceOptions } from '../options'
import { freeName } from '../records'

/** Галочки, которые в тренажёре только видны: в модели роутера их нет. */
const FIXED = { alwaysBroadcast: false, addArp: false, conflictDetection: true }

type ServerDraft = Omit<DhcpServer, 'id'> & typeof FIXED

/** Срок аренды, который RouterOS предлагает сам. */
export const LEASE_TIME: Record<RosVersion, string> = { v6: '00:10:00', v7: '00:30:00' }

/** «00:10:00», «1d 00:00:00» или «10m» */
export const isDuration = (text: string): boolean => /^([0-9]+d )?[0-9]{1,2}:[0-9]{2}:[0-9]{2}$|^([0-9]+[wdhms])+$/.test(text.trim())

/** Адрес роутера на интерфейсе: по нему сервер понимает, какую сеть раздаёт. */
export const addressOn = (ctx: Ctx, ifaceId: string): RuntimeAddress | undefined => ctx.runtime.addresses.find((item) => item.ifaceId === ifaceId && !item.disabled)

export const dhcpServerDialog = defineDialog<ServerDraft>({
  id: 'dhcp-server',
  title: (draft, ctx, itemId) => (itemId === null ? 'New DHCP Server' : `DHCP Server <${findItem(ctx.config, 'dhcpServers', itemId)?.name ?? draft.name}>`),
  collection: 'dhcpServers',
  about: 'Сам сервер: на каком интерфейсе раздаёт, из какого пула и на какой срок. Шлюз и DNS лежат отдельно, на вкладке Networks.',
  winbox4: 'Те же поля, а OK и Apply внизу.',
  tabs: [
    {
      id: 'generic',
      label: 'Generic',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя для себя. Мастер называет сервер dhcp1.' },
        { kind: 'select', key: 'ifaceId', label: 'Interface', options: (ctx) => ifaceOptions(ctx), hint: 'Где раздавать адреса. Порт, который стоит в мосту, не подойдёт: выбирай сам мост.' },
        { kind: 'closed', key: 'relay', label: 'Relay', hint: 'Нужен, когда адреса раздают в другую сеть через ещё один роутер. Дома поле пустое.' },
        {
          kind: 'text',
          key: 'leaseTime',
          label: 'Lease Time',
          hint: 'На сколько выдают адрес: часы, минуты, секунды. Пока устройство в сети, оно продлевает срок само.',
          diff: 'Мастер DHCP Setup в v6 предлагает 00:10:00, в свежих v7 — 00:30:00.',
        },
        {
          kind: 'select',
          key: 'poolId',
          label: 'Address Pool',
          options: (ctx) => [{ value: 'static-only', label: 'static-only' }, ...ctx.config.pools.map((pool) => ({ value: pool.id, label: pool.name }))],
          hint: 'Из какого запаса брать адреса. static-only значит «только тем, за кем адрес закреплён на вкладке Leases».',
        },
        { kind: 'divider', key: 'line-1' },
        { kind: 'check', key: 'alwaysBroadcast', label: 'Always Broadcast', readOnly: true, hint: 'Отвечать на всю сеть, а не лично устройству. Выручает редкие устройства, которые личного ответа не слышат.' },
        { kind: 'check', key: 'addArp', label: 'Add ARP For Leases', readOnly: true, hint: 'Записывать пару «адрес — MAC» в таблицу ARP при выдаче. Нужно в сетях, куда пускают только своих.' },
        { kind: 'check', key: 'conflictDetection', label: 'Conflict Detection', readOnly: true, hint: 'Перед выдачей проверить, не занял ли кто-то этот адрес сам.' },
      ],
    },
  ],
  create: (ctx) => ({ name: freeName(ctx.config.dhcpServers, 'dhcp'), ifaceId: ifaceOptions(ctx)[0]?.value ?? '', leaseTime: LEASE_TIME[ctx.version], poolId: 'static-only', disabled: false, comment: '', ...FIXED }),
  load: (itemId, ctx) => {
    const server = findItem(ctx.config, 'dhcpServers', itemId)
    if (!server) return null
    const { id: _id, ...draft } = server
    return { ...draft, ...FIXED }
  },
  validate: (draft, ctx, itemId) => {
    if (!isDuration(draft.leaseTime)) return expected('Lease Time', 'time')
    const what = itemId === null ? 'add New DHCP Server' : `change DHCP Server <${draft.name}>`
    const others = ctx.config.dhcpServers.filter((server) => server.id !== itemId)
    if (others.some((server) => server.name === draft.name)) return `Couldn't ${what} - server with such name already exists (6)`
    if (others.some((server) => server.ifaceId === draft.ifaceId)) return `Couldn't ${what} - server or relay with such interface already exists (6)`
    return null
  },
  save: ({ alwaysBroadcast: _broadcast, addArp: _arp, conflictDetection: _conflict, ...draft }, ctx, itemId) => {
    if (itemId !== null) return { config: updateItem(ctx.config, 'dhcpServers', itemId, draft), itemId }
    const id = nextId(ctx.config, 'dhcpServers', 'dhcp')
    return { config: addItem(ctx.config, 'dhcpServers', { ...draft, id }), itemId: id }
  },
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
