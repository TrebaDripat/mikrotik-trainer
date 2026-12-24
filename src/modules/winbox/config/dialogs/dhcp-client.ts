import { addItem, findItem, ifaceName, nextId, updateItem } from '@/core/router/edit'
import type { DhcpClient } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { ifaceOptions, plain } from '../options'
import { boundWan, EXPIRES_AFTER } from '../windows/dhcp-client'

type ClientDraft = Pick<DhcpClient, 'ifaceId' | 'usePeerDns' | 'usePeerNtp' | 'addDefaultRoute' | 'disabled'>

const title = (ctx: Ctx, itemId: string | null) => (itemId === null ? 'New DHCP Client' : `DHCP Client <${ifaceName(ctx.config, findItem(ctx.config, 'dhcpClients', itemId)?.ifaceId ?? '')}>`)

export const dhcpClientDialog = defineDialog<ClientDraft>({
  id: 'dhcp-client',
  title: (_draft, ctx, itemId) => title(ctx, itemId),
  collection: 'dhcpClients',
  about: 'Просьба «дай мне адрес», которую роутер отправляет провайдеру. Вкладка Status показывает, что провайдер ответил.',
  winbox4: 'Те же поля, вкладки идут одной прокручиваемой страницей.',
  tabs: [
    {
      id: 'dhcp',
      label: 'DHCP',
      fields: [
        { kind: 'select', key: 'ifaceId', label: 'Interface', options: (ctx) => ifaceOptions(ctx), hint: 'На каком порту просить адрес: там, куда воткнут кабель провайдера.' },
        { kind: 'check', key: 'usePeerDns', label: 'Use Peer DNS', hint: 'Взять у провайдера и адрес сервера имён. Без него роутер не узнает, какой адрес у сайта. Снимают, когда серверы вписывают в IP > DNS руками.' },
        { kind: 'check', key: 'usePeerNtp', label: 'Use Peer NTP', hint: 'Взять у провайдера сервер точного времени, если он его сообщает.' },
        {
          kind: 'select',
          key: 'addDefaultRoute',
          label: 'Add Default Route',
          options: () => plain('yes', 'no', 'special-classless'),
          hint: 'Добавить дорогу в интернет через провайдера: строку 0.0.0.0/0 в IP > Routes. yes — обычный выбор. no ставят, когда маршрутами управляют вручную.',
        },
      ],
    },
    { id: 'advanced', label: 'Advanced', stub: 'Что роутер сообщает о себе (hostname, clientid) и Default Route Distance — насколько этот провайдер важнее других. Пригодится, когда провайдеров двое.' },
    {
      id: 'status',
      label: 'Status',
      fields: [
        { kind: 'info', key: 'address', label: 'IP Address', value: (_draft, ctx, itemId) => { const wan = boundWan(itemId, ctx); return wan ? `${wan.address}/${wan.prefix}` : '' }, hint: 'Адрес, который выдал провайдер. Под ним твой роутер видят в интернете.' },
        { kind: 'info', key: 'gateway', label: 'Gateway', value: (_draft, ctx, itemId) => boundWan(itemId, ctx)?.gateway ?? '', hint: 'Роутер провайдера: туда уходит всё, что не домашнее.' },
        { kind: 'info', key: 'dhcpServer', label: 'DHCP Server', value: (_draft, ctx, itemId) => boundWan(itemId, ctx)?.gateway ?? '', hint: 'Кто именно ответил на просьбу об адресе.' },
        { kind: 'info', key: 'expiresAfter', label: 'Expires After', value: (_draft, ctx, itemId) => (boundWan(itemId, ctx) ? EXPIRES_AFTER : ''), hint: 'Через сколько закончится аренда. Продлевает её роутер сам, следить не нужно.' },
        { kind: 'info', key: 'primaryDns', label: 'Primary DNS', value: (_draft, ctx, itemId) => boundWan(itemId, ctx)?.dns[0] ?? '', hint: 'Сервер имён, который предложил провайдер.' },
        { kind: 'info', key: 'secondaryDns', label: 'Secondary DNS', value: (_draft, ctx, itemId) => boundWan(itemId, ctx)?.dns[1] ?? '', hint: 'Запасной сервер имён. Бывает не у всех.' },
        { kind: 'info', key: 'primaryNtp', label: 'Primary NTP', value: () => '', hint: 'Сервер точного времени. Пусто — провайдер его не сообщил.' },
        { kind: 'info', key: 'secondaryNtp', label: 'Secondary NTP', value: () => '', hint: 'Запасной сервер точного времени.' },
      ],
    },
  ],
  create: (ctx) => ({ ifaceId: ifaceOptions(ctx)[0]?.value ?? '', usePeerDns: true, usePeerNtp: true, addDefaultRoute: 'yes', disabled: false }),
  load: (itemId, ctx) => {
    const client = findItem(ctx.config, 'dhcpClients', itemId)
    if (!client) return null
    const { ifaceId, usePeerDns, usePeerNtp, addDefaultRoute, disabled } = client
    return { ifaceId, usePeerDns, usePeerNtp, addDefaultRoute, disabled }
  },
  validate: (draft, ctx, itemId) => {
    const what = `${itemId === null ? 'add' : 'change'} ${title(ctx, itemId)}`
    return ctx.config.dhcpClients.some((client) => client.id !== itemId && client.ifaceId === draft.ifaceId) ? `Couldn't ${what} - dhcp-client on that interface already exists (6)` : null
  },
  save: (draft, ctx, itemId) => {
    const { ifaceId, usePeerDns, usePeerNtp, addDefaultRoute } = draft
    const fields = { ifaceId, usePeerDns, usePeerNtp, addDefaultRoute }
    if (itemId !== null) return { config: updateItem(ctx.config, 'dhcpClients', itemId, fields), itemId }
    const id = nextId(ctx.config, 'dhcpClients', 'dhcp-client')
    return { config: addItem(ctx.config, 'dhcpClients', { ...fields, id, disabled: draft.disabled, comment: '' }), itemId: id }
  },
  buttons: [
    { id: 'release', label: 'Release', enabled: (_ctx, _draft, itemId) => itemId !== null, run: { stub: 'Отказаться от адреса и попросить заново.' } },
    { id: 'renew', label: 'Renew', enabled: (_ctx, _draft, itemId) => itemId !== null, run: { stub: 'Продлить аренду того же адреса, не дожидаясь срока.' } },
  ],
  status: (draft, ctx, itemId) => [draft.disabled ? 'disabled' : 'enabled', (itemId !== null && ctx.runtime.dhcpClientStatus[itemId]) || ''],
})
