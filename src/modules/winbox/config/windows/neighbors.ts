import type { WindowDef } from '../../engine/types'

export const neighborsWindow: WindowDef = {
  id: 'neighbors',
  title: 'Neighbor List',
  size: { w: 760, h: 270 },
  about: 'Соседи, которые сами о себе рассказали: другие MikroTik, свитчи, точки. Кнопка Discovery Settings решает, где о себе рассказывает этот роутер.',
  diff: 'В v7 добавились вкладка LLDP и новые поля в Discovery Settings.',
  winbox4: 'То же место: IP > Neighbors. Discovery Settings стоит в полосе справа.',
  tabs: [
    {
      id: 'neighbors',
      label: 'Neighbors',
      list: {
        columns: [
          { id: 'interface', label: 'Interface', width: 90 },
          { id: 'ipAddress', label: 'IP Address', width: 100 },
          { id: 'macAddress', label: 'MAC Address', width: 120 },
          { id: 'identity', label: 'Identity', width: 90 },
          { id: 'platform', label: 'Platform', width: 80 },
          { id: 'version', label: 'Version', width: 90 },
          { id: 'boardName', label: 'Board Name', width: 100 },
        ],
        rows: () => [],
        buttons: [{ id: 'discovery-settings', label: 'Discovery Settings', run: { dialog: 'discovery-settings' }, hint: 'На каких интерфейсах роутер объявляет себя соседям и слушает их.' }],
        empty: 'Пусто: других сетевых железок в учебной сети нет, а ноутбук и камера о себе так не рассказывают.',
      },
    },
    { id: 'lldp', label: 'LLDP', versions: ['v7'], stub: 'Подробности от соседей, которые говорят на LLDP. Помогает понять, в какой порт какого свитча уходит кабель.', diff: 'В v6 такой вкладки не было.' },
  ],
}
