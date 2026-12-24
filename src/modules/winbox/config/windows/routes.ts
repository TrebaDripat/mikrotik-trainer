import { ifaceName } from '@/core/router/edit'
import type { RuntimeRoute } from '@/core/router/runtime'
import { inCidr, parseCidr } from '@/shared/net/ip'
import type { Ctx, WindowDef } from '../../engine/types'

/** Через какой интерфейс виден шлюз. Пусто - ни через какой. */
export function gatewayIface(gateway: string, ctx: Ctx): string {
  const home = ctx.runtime.addresses.find((item) => !item.disabled && inCidr(gateway, item.address))
  return home ? ifaceName(ctx.config, home.ifaceId) : ''
}

/** v6 дописывает к шлюзу, виден ли он и через что. */
function gatewayCell(route: RuntimeRoute, ctx: Ctx): string {
  if (ctx.version === 'v7' || route.disabled) return route.gateway
  if (!route.active) return `${route.gateway} unreachable`
  return `${route.gateway} reachable ${gatewayIface(route.gateway, ctx)}`.trim()
}

const byDestination = (a: RuntimeRoute, b: RuntimeRoute) => (parseCidr(a.dstAddress)?.ip ?? 0) - (parseCidr(b.dstAddress)?.ip ?? 0)

export const routesWindow: WindowDef = {
  id: 'routes',
  title: 'Route List',
  size: { w: 700, h: 270 },
  about: 'Дорожные указатели: чтобы попасть в такую-то сеть, отдай пакет такому-то соседу. 0.0.0.0/0 — указатель «всё остальное», по нему идут в интернет.',
  diff: 'В v7 вкладка Rules переехала в меню Routing, а VRF — в IP > VRF. Вместо Routing Mark теперь Routing Table. Последняя буква флагов в v7 маленькая и говорит, откуда маршрут: DAC стало DAc, а маршрут от DHCP Client вместо DAS показан как DAd.',
  winbox4: 'То же место: IP > Routes. Вместо синего плюса — кнопка New.',
  tabs: [
    {
      id: 'routes',
      label: 'Routes',
      list: {
        collection: 'routes',
        add: { dialog: 'route' },
        open: (rowId) => ({ dialog: 'route', itemId: rowId }),
        columns: [
          { id: 'dstAddress', label: 'Dst. Address', width: 130 },
          { id: 'gateway', label: 'Gateway', width: 220 },
          { id: 'distance', label: 'Distance', width: 60, align: 'right' },
          { id: 'routingMark', label: 'Routing Mark', width: 86, versions: ['v6'] },
          { id: 'routingTable', label: 'Routing Table', width: 86, versions: ['v7'] },
          { id: 'prefSource', label: 'Pref. Source', width: 100 },
        ],
        rows: (ctx) =>
          [...ctx.runtime.routes].sort(byDestination).map((route) => ({
            id: route.id,
            flags: route.flags,
            comment: route.comment,
            disabled: route.disabled,
            icon: 'row-route',
            cells: {
              dstAddress: route.dstAddress,
              gateway: gatewayCell(route, ctx),
              distance: String(route.distance),
              routingMark: '',
              routingTable: 'main',
              prefSource: route.prefSource,
            },
          })),
        empty: 'Пока пусто: у роутера нет ни адресов, ни дороги в интернет. Маршруты появятся сами вместе с адресами.',
      },
    },
    { id: 'nexthops', label: 'Nexthops', versions: ['v6'], stub: 'Все соседи, которым роутер отдаёт пакеты, и видны ли они сейчас.' },
    { id: 'rules', label: 'Rules', versions: ['v6'], stub: 'Правила «этот трафик веди по другой таблице маршрутов». Нужны, когда провайдеров двое.', diff: 'В v7 это отдельный пункт: Routing > Rules.' },
    { id: 'vrf', label: 'VRF', versions: ['v6'], stub: 'Несколько независимых таблиц маршрутов в одном роутере. Дома не нужно.', diff: 'В v7 это отдельный пункт: IP > VRF.' },
  ],
}
