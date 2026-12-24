import type { WindowDef } from '../../engine/types'
import { isSsl } from '../dialogs/service'
import { nameOf } from '../records'

export const servicesWindow: WindowDef = {
  id: 'services',
  title: 'IP Service List',
  size: { w: 660, h: 300 },
  about: 'Двери в сам роутер: через какие службы в него можно войти. Список постоянный, лишнее не удаляют, а выключают.',
  diff: 'В v7 прибавились колонки VRF и Max Sessions. На живом роутере с новой v7 в списке бывают ещё строки с буквой D, например btest и resolver: их роутер показывает сам, а меняют их в своих разделах меню.',
  winbox4: 'То же место: IP > Services. Включают и выключают кнопками Enable и Disable.',
  tabs: [
    {
      id: 'services',
      label: 'Services',
      list: {
        collection: 'services',
        fixed: true,
        open: (rowId) => ({ dialog: 'service', itemId: rowId }),
        // В WinBox красного минуса в этом окне нет вовсе.
        refuse: (rowId, operation, { config }) => (operation === 'remove' ? `Couldn't remove IP Service <${nameOf(config.services, rowId)}> - can not remove builtin entry (6)` : null),
        columns: [
          { id: 'name', label: 'Name', width: 90 },
          { id: 'port', label: 'Port', width: 60, align: 'right' },
          { id: 'availableFrom', label: 'Available From', width: 170 },
          { id: 'certificate', label: 'Certificate', width: 90 },
          { id: 'vrf', label: 'VRF', width: 60, versions: ['v7'] },
          { id: 'tlsVersion', label: 'TLS Version', width: 90, versions: ['v7'] },
          { id: 'maxSessions', label: 'Max Sessions', width: 90, align: 'right', versions: ['v7'] },
        ],
        rows: ({ config }) =>
          config.services.map((service) => ({
            id: service.id,
            flags: service.disabled ? 'X' : '',
            comment: service.comment,
            disabled: service.disabled,
            icon: 'row-plain',
            cells: {
              name: service.name,
              port: service.port,
              availableFrom: service.availableFrom.join(', '),
              certificate: isSsl(service.name) ? 'none' : '',
              vrf: 'main',
              tlsVersion: isSsl(service.name) ? 'any' : '',
              maxSessions: '20',
            },
          })),
      },
    },
  ],
}
