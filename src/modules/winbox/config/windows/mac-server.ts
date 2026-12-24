import { PLAN } from '@/shared/net/plan'
import type { WindowDef } from '../../engine/types'

export const macServerWindow: WindowDef = {
  id: 'mac-server',
  title: 'MAC Server',
  size: { w: 560, h: 240 },
  about: 'Вход в роутер по MAC-адресу, без IP. Правила IP > Firewall этот вход не останавливают, поэтому его закрывают здесь.',
  diff: 'Окно одинаковое. В старых v6, до 6.41, вместо кнопок были вкладки.',
  winbox4: 'То же место: Tools > MAC Server. Три кнопки стоят в полосе справа.',
  tabs: [
    {
      id: 'sessions',
      label: 'MAC Telnet Sessions',
      list: {
        columns: [
          { id: 'interface', label: 'Interface', width: 150 },
          { id: 'srcAddress', label: 'Src. Address', width: 160 },
          { id: 'uptime', label: 'Uptime', width: 110 },
        ],
        rows: () => [],
        buttons: [
          { id: 'mac-telnet', label: 'MAC Telnet Server', run: { dialog: 'mac-telnet-server' }, hint: 'Кого пускать в консоль по MAC-адресу.' },
          { id: 'mac-winbox', label: 'MAC WinBox Server', run: { dialog: 'mac-winbox-server' }, hint: `Кого пускать в WinBox по MAC-адресу. Обычно — только список ${PLAN.lanList}.` },
          { id: 'mac-ping', label: 'MAC Ping Server', run: { dialog: 'mac-ping-server' }, hint: 'Отвечать ли на ping по MAC-адресу.' },
        ],
        empty: 'Здесь видно, кто сидит в консоли через MAC Telnet прямо сейчас. Никого.',
      },
    },
  ],
}
