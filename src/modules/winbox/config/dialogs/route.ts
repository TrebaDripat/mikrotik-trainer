import { addItem, findItem, nextId, updateItem } from '@/core/router/edit'
import type { StaticRoute } from '@/core/router/types'
import { networkOf, parseIp } from '@/shared/net/ip'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { expected } from '../matcher'
import { plain } from '../options'
import { gatewayIface } from '../windows/routes'

type RouteDraft = Pick<StaticRoute, 'dstAddress' | 'gateway' | 'checkGateway' | 'disabled'> & { distance: string; suppressHwOffload: boolean; blackhole: boolean }

/** Все маршруты, в том числе динамические: их диалог тоже открывается, но менять их нельзя. */
const routeById = (itemId: string | null, ctx: Ctx) => ctx.runtime.routes.find((route) => route.id === itemId)
const title = (ctx: Ctx, itemId: string | null) => (itemId === null ? 'New Route' : `Route <${routeById(itemId, ctx)?.dstAddress ?? ''}>`)

export const routeDialog = defineDialog<RouteDraft>({
  id: 'route',
  title: (_draft, ctx, itemId) => title(ctx, itemId),
  collection: 'routes',
  about: 'Один указатель: «чтобы попасть в Dst. Address, отдай пакет в Gateway». Если подходят несколько, побеждает самый точный, а среди одинаковых — с меньшим Distance.',
  winbox4: 'Те же поля на одной прокручиваемой странице.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'dstAddress', label: 'Dst. Address', hint: 'Куда ведёт дорога: сеть вместе с маской. 0.0.0.0/0 — любой адрес, то есть интернет.' },
        { kind: 'text', key: 'gateway', label: 'Gateway', hint: 'Адрес соседа, которому отдать пакет. Он должен быть в одной сети с роутером, иначе маршрут не заработает. Имя интерфейса сюда пишут только для соединений вроде PPPoE, в тренажёре нужен адрес.' },
        {
          kind: 'info',
          key: 'immediateGateway',
          label: 'Immediate Gateway',
          versions: ['v7'],
          value: (draft, ctx) => { const iface = gatewayIface(draft.gateway, ctx); return iface && `${draft.gateway}%${iface}` },
          hint: 'Кому и через какой порт пакет уйдёт на самом деле. Заполняет сам роутер.',
        },
        { kind: 'info', key: 'localAddress', label: 'Local Address', versions: ['v7'], value: (_draft, ctx, itemId) => routeById(itemId, ctx)?.prefSource ?? '', hint: 'Каким своим адресом роутер подпишется, отправляя пакет этой дорогой. Заполняет сам.' },
        {
          kind: 'select',
          key: 'checkGateway',
          label: 'Check Gateway',
          optional: true,
          options: () => plain('arp', 'ping'),
          hint: 'Проверять, жив ли сосед. Если замолчал, маршрут выключится сам и трафик пойдёт по запасному. Нужно при двух провайдерах.',
        },
        { kind: 'info', key: 'type', label: 'Type', versions: ['v6'], value: () => 'unicast', hint: 'Обычный маршрут. Другие виды нужны, чтобы нарочно не пускать пакеты в какую-то сеть.' },
        { kind: 'check', key: 'suppressHwOffload', label: 'Suppress Hw Offload', versions: ['v7'], readOnly: true, hint: 'Не отдавать этот маршрут микросхеме свитча. Касается больших моделей.' },
        { kind: 'text', key: 'distance', label: 'Distance', hint: 'Насколько дорога далёкая. Из двух одинаковых маршрутов работает тот, где число меньше. У запасного провайдера ставят 2.' },
        { kind: 'info', key: 'scope', label: 'Scope', value: () => '30', hint: 'Нужен, когда один маршрут опирается на другой. Обычно не трогают.' },
        { kind: 'info', key: 'targetScope', label: 'Target Scope', value: () => '10', hint: 'Пара к Scope. Обычно не трогают.' },
        { kind: 'closed', key: 'vrfInterface', label: 'VRF Interface', versions: ['v7'], hint: 'Для роутеров с несколькими независимыми таблицами маршрутов.' },
        { kind: 'closed', key: 'routingMark', label: 'Routing Mark', versions: ['v6'], hint: 'Маршрут только для трафика с такой меткой. Метку ставят в Firewall > Mangle, чаще всего ради двух провайдеров. В v7 вместо этого поля Routing Table.' },
        { kind: 'info', key: 'routingTable', label: 'Routing Table', versions: ['v7'], value: () => 'main', hint: 'В какой таблице лежит маршрут. main — главная, её хватает почти всегда. В v6 на этом месте было поле Routing Mark.' },
        { kind: 'closed', key: 'prefSource', label: 'Pref. Source', hint: 'Каким своим адресом роутер подпишется на этой дороге. Пусто — выберет сам.' },
        { kind: 'check', key: 'blackhole', label: 'Blackhole', versions: ['v7'], readOnly: true, hint: 'Молча выбрасывать всё, что идёт в эту сеть. В v6 то же самое выбирали в поле Type.' },
      ],
    },
    { id: 'attributes', label: 'Attributes', versions: ['v6'], stub: 'Поля протокола BGP, по которому провайдеры обмениваются маршрутами. Дома не нужны.' },
  ],
  create: () => ({ dstAddress: '0.0.0.0/0', gateway: '', checkGateway: '', distance: '1', suppressHwOffload: false, blackhole: false, disabled: false }),
  load: (itemId, ctx) => {
    const route = routeById(itemId, ctx)
    if (!route) return null
    const checkGateway = findItem(ctx.config, 'routes', itemId)?.checkGateway ?? ''
    return { dstAddress: route.dstAddress, gateway: route.gateway, checkGateway, distance: String(route.distance), suppressHwOffload: false, blackhole: false, disabled: route.disabled }
  },
  locked: (itemId, ctx) => !findItem(ctx.config, 'routes', itemId),
  validate: (draft, ctx, itemId) => {
    const what = `${itemId === null ? 'add' : 'change'} ${title(ctx, itemId)}`
    const distance = Number(draft.distance)
    if (networkOf(draft.dstAddress) === null) return expected('Dst. Address', 'ip address')
    if (parseIp(draft.gateway) === null) return expected('Gateway', 'ip address')
    if (Number.isNaN(distance)) return expected('Distance', 'integer')
    return Number.isInteger(distance) && distance >= 1 && distance <= 255 ? null : `Couldn't ${what} - value of distance out of range (1..255) (6)`
  },
  save: (draft, ctx, itemId) => {
    const fields = { dstAddress: networkOf(draft.dstAddress) ?? draft.dstAddress, gateway: draft.gateway.trim(), distance: Number(draft.distance), checkGateway: draft.checkGateway }
    if (itemId !== null) return { config: updateItem(ctx.config, 'routes', itemId, fields), itemId }
    const id = nextId(ctx.config, 'routes', 'route')
    return { config: addItem(ctx.config, 'routes', { ...fields, id, disabled: draft.disabled, comment: '' }), itemId: id }
  },
  status: (draft, ctx, itemId) => [draft.disabled ? 'disabled' : 'enabled', routeById(itemId, ctx)?.active ? 'active' : ''],
})
