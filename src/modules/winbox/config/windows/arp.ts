import { ifaceName } from '@/core/router/edit'
import { arpTable } from '@/core/sim/tools'
import { worldOf } from '@/core/sim/world'
import type { WindowDef } from '../../engine/types'

export const arpWindow: WindowDef = {
  id: 'arp',
  title: 'ARP List',
  size: { w: 560, h: 300 },
  about: 'Записная книжка роутера: какой MAC-адрес у какого IP. Строка появляется, когда роутер спросил «у кого этот адрес» и ему ответили. Буквы: D — роутер записал сам, C — MAC известен. Строка без C: спросили, а никто не отозвался.',
  diff: 'В v7 есть колонка Status: reachable — недавно отвечал, failed — не отозвался. В v6 об этом говорит только буква C.',
  winbox4: 'То же место: IP > ARP.',
  tabs: [
    {
      id: 'arp',
      label: 'ARP',
      list: {
        columns: [
          { id: 'ip', label: 'IP Address', width: 130 },
          { id: 'mac', label: 'MAC Address', width: 150 },
          { id: 'iface', label: 'Interface', width: 120 },
          { id: 'status', label: 'Status', width: 90, versions: ['v7'] },
        ],
        rows: ({ config, version }) =>
          arpTable(worldOf(config, version)).map(({ ip, mac, ifaceId }) => ({
            id: ip,
            flags: mac ? 'DC' : 'D',
            icon: 'row-address',
            cells: { ip, mac, iface: ifaceName(config, ifaceId), status: mac ? 'reachable' : 'failed' },
          })),
        buttons: [{ id: 'make-static', label: 'Make Static', needsRow: true, run: { stub: 'Прибивает пару «IP и MAC» намертво. Нужно редко: устройство заменят, MAC станет другим, и связь пропадёт. Постоянный адрес закрепляют в IP > DHCP Server > Leases.' } }],
        empty: 'Пока пусто: роутер ещё ни с кем не разговаривал.',
      },
    },
  ],
}
