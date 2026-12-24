import type { WindowDef } from '../../engine/types'

export const poolWindow: WindowDef = {
  id: 'pool',
  title: 'IP Pool',
  size: { w: 480, h: 260 },
  about: 'Запасы адресов. DHCP-сервер берёт отсюда адреса для устройств; мастер DHCP Setup создаёт пул сам.',
  winbox4: 'То же место: IP > Pool.',
  tabs: [
    {
      id: 'pools',
      label: 'Pools',
      list: {
        collection: 'pools',
        alwaysOn: true,
        add: { dialog: 'pool' },
        open: (rowId) => ({ dialog: 'pool', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 110 },
          { id: 'ranges', label: 'Addresses', width: 220 },
          { id: 'nextPool', label: 'Next Pool', width: 90 },
        ],
        rows: (ctx) =>
          ctx.config.pools.map((pool) => ({
            id: pool.id,
            flags: pool.disabled ? 'X' : '',
            comment: pool.comment,
            disabled: pool.disabled,
            icon: 'row-plain',
            cells: { name: pool.name, ranges: pool.ranges, nextPool: 'none' },
          })),
        empty: 'Пока пусто. Пул появится сам, когда пройдёшь мастер DHCP Setup.',
      },
    },
    {
      id: 'used',
      label: 'Used Addresses',
      list: {
        columns: [
          { id: 'pool', label: 'Pool', width: 100 },
          { id: 'address', label: 'Address', width: 110 },
          { id: 'owner', label: 'Owner', width: 70 },
          { id: 'info', label: 'Info', width: 140 },
        ],
        // Из пула взяты только временные адреса: закреплённые на вкладке Leases раздаются мимо него.
        rows: (ctx) =>
          ctx.runtime.leases
            .filter((lease) => lease.dynamic)
            .map((lease) => {
              const server = ctx.config.dhcpServers.find((item) => item.id === lease.serverId)
              const pool = ctx.config.pools.find((item) => item.id === server?.poolId)
              return { id: lease.id, icon: 'row-address', cells: { pool: pool?.name ?? '', address: lease.address, owner: 'DHCP', info: lease.mac } }
            }),
        empty: 'Из пулов пока никто ничего не взял.',
      },
    },
  ],
}
