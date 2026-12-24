import { ifaceById, ifaceName } from '@/core/router/edit'
import type { RouterRuntime } from '@/core/router/runtime'
import type { DhcpClient, RosVersion } from '@/core/router/types'
import type { Ctx, Row, WindowDef } from '../../engine/types'

/** Порт внутри моста сам адрес не получает. Тексты настоящие, в v7 фразу чуть дополнили. */
const ON_SLAVE: Record<RosVersion, string> = {
  v6: 'DHCP client can not run on slave interface!',
  v7: 'DHCP client can not run on slave or passthrough interface!',
}

/** Сколько осталось до конца аренды у провайдера: в тренажёре время стоит. */
export const EXPIRES_AFTER = '23:58:41'

/** Что выдал провайдер этому клиенту, или null, пока не договорились. */
export const boundWan = (clientId: string | null, ctx: Ctx): RouterRuntime['wan'] =>
  clientId !== null && ctx.runtime.dhcpClientStatus[clientId] === 'bound' ? ctx.runtime.wan : null

function clientRow(client: DhcpClient, ctx: Ctx): Row {
  const lost = !ifaceById(ctx.config, client.ifaceId)
  const slave = ctx.runtime.bridgePorts.some((port) => port.ifaceId === client.ifaceId && !port.disabled)
  const broken = !client.disabled && (lost || slave)
  const wan = boundWan(client.id, ctx)
  return {
    id: client.id,
    flags: client.disabled ? 'X' : broken ? 'I' : '',
    comment: broken && slave ? ON_SLAVE[ctx.version] : client.comment,
    disabled: client.disabled,
    invalid: broken,
    icon: 'row-plain',
    cells: {
      iface: ifaceName(ctx.config, client.ifaceId),
      usePeerDns: client.usePeerDns ? 'yes' : 'no',
      addDefaultRoute: client.addDefaultRoute,
      address: wan ? `${wan.address}/${wan.prefix}` : '',
      expiresAfter: wan ? EXPIRES_AFTER : '',
      status: broken ? '' : (ctx.runtime.dhcpClientStatus[client.id] ?? ''),
    },
  }
}

export const dhcpClientWindow: WindowDef = {
  id: 'dhcp-client',
  title: 'DHCP Client',
  size: { w: 690, h: 250 },
  about: 'Здесь роутер сам просит адрес у провайдера, как телефон у домашнего Wi-Fi. Запись нужна на том порту, куда воткнут кабель провайдера. bound в колонке Status — адрес получен.',
  winbox4: 'То же место: IP > DHCP Client. Вместо синего плюса — кнопка New, а Release и Renew — в полосе справа.',
  tabs: [
    {
      id: 'client',
      label: 'DHCP Client',
      list: {
        collection: 'dhcpClients',
        add: { dialog: 'dhcp-client' },
        open: (rowId) => ({ dialog: 'dhcp-client', itemId: rowId }),
        columns: [
          { id: 'iface', label: 'Interface', width: 110 },
          { id: 'usePeerDns', label: 'Use Peer DNS', width: 96 },
          { id: 'addDefaultRoute', label: 'Add Default Route', width: 116 },
          { id: 'address', label: 'IP Address', width: 120 },
          { id: 'expiresAfter', label: 'Expires After', width: 82 },
          { id: 'status', label: 'Status', width: 86 },
        ],
        rows: (ctx) => ctx.config.dhcpClients.map((client) => clientRow(client, ctx)),
        buttons: [
          { id: 'release', label: 'Release', needsRow: true, run: { stub: 'Отказаться от адреса и попросить заново. Помогает, когда провайдер что-то поменял, а роутер держится за старое.' } },
          { id: 'renew', label: 'Renew', needsRow: true, run: { stub: 'Продлить аренду того же адреса, не дожидаясь срока.' } },
        ],
        empty: 'Пока пусто: роутер ни у кого не просит адрес.',
      },
    },
    { id: 'options', label: 'DHCP Client Options', stub: 'Дополнительные сведения о себе, которые роутер сообщает провайдеру. Нужны, только если провайдер об этом прямо просит.' },
  ],
}
