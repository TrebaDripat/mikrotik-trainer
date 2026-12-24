import { ifaceById, ifaceName } from '@/core/router/edit'
import type { WindowDef } from '../../engine/types'

export const addressesWindow: WindowDef = {
  id: 'addresses',
  title: 'Address List',
  size: { w: 480, h: 260 },
  about: 'IP-адреса самого роутера. Адрес всегда висит на интерфейсе: по нему роутер понимает, какая сеть за этим портом или мостом. Буква D — адрес получен сам, от провайдера.',
  winbox4: 'То же место: IP > Addresses. Вместо синего плюса — кнопка New.',
  tabs: [
    {
      id: 'list',
      label: 'Address List',
      list: {
        collection: 'addresses',
        add: { dialog: 'address' },
        open: (rowId) => ({ dialog: 'address', itemId: rowId }),
        columns: [
          { id: 'address', label: 'Address', width: 150 },
          { id: 'network', label: 'Network', width: 120 },
          { id: 'iface', label: 'Interface', width: 130 },
        ],
        rows: (ctx) =>
          ctx.runtime.addresses.map((item) => {
            const lost = !ifaceById(ctx.config, item.ifaceId)
            return {
              id: item.id,
              flags: item.disabled ? 'X' : `${item.dynamic ? 'D' : ''}${lost ? 'I' : ''}`,
              comment: item.comment,
              disabled: item.disabled,
              invalid: lost,
              icon: 'row-address',
              cells: { address: item.address, network: item.network, iface: ifaceName(ctx.config, item.ifaceId) },
            }
          }),
        empty: 'Пока пусто: у роутера нет ни одного адреса. Такой роутер WinBox находит на вкладке Neighbors и подключается к нему по MAC.',
      },
    },
  ],
}
