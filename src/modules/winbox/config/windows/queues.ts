import { UNLIMITED } from '@/core/router/speed'
import type { WindowDef } from '../../engine/types'
import { targetName } from '../dialogs/simple-queue'

export const queuesWindow: WindowDef = {
  id: 'queues',
  title: 'Queue List',
  size: { w: 780, h: 290 },
  about: 'Кому сколько скорости. Очередь придерживает пакеты того, кто разогнался больше положенного.',
  winbox4: 'Тот же пункт Queues. Вместо синего плюса — кнопка New.',
  tabs: [
    {
      id: 'simple',
      label: 'Simple Queues',
      list: {
        collection: 'queues',
        reorder: true,
        add: { dialog: 'simple-queue' },
        open: (rowId) => ({ dialog: 'simple-queue', itemId: rowId }),
        columns: [
          { id: 'n', label: '#', width: 34, align: 'right' },
          { id: 'name', label: 'Name', width: 110 },
          { id: 'target', label: 'Target', width: 130 },
          { id: 'upload', label: 'Upload Max Limit', width: 110, align: 'right' },
          { id: 'download', label: 'Download Max Limit', width: 125, align: 'right' },
          { id: 'packetMarks', label: 'Packet Marks', width: 90 },
          { id: 'total', label: 'Total Max Limit (bits/s)', width: 145, align: 'right' },
        ],
        rows: (ctx) =>
          ctx.config.queues.map((queue, index) => ({
            id: queue.id,
            flags: queue.disabled ? 'X' : '',
            comment: queue.comment,
            disabled: queue.disabled,
            icon: 'row-plain',
            cells: { n: String(index), name: queue.name, target: targetName(ctx, queue.target), upload: queue.uploadLimit || UNLIMITED, download: queue.downloadLimit || UNLIMITED, packetMarks: '', total: UNLIMITED },
          })),
        buttons: [
          { id: 'reset-counters', label: 'Reset Counters', needsRow: true, run: { stub: 'Обнуляет счётчики выбранной очереди. Удобно, чтобы проверить, попадает ли в неё трафик.' } },
          { id: 'reset-all-counters', label: 'Reset All Counters', run: { stub: 'Обнуляет счётчики всех очередей.' } },
        ],
        empty: 'Пока пусто: скорость никому не ограничена, и один гость с большим файлом может занять весь канал.',
      },
    },
    { id: 'interface-queues', label: 'Interface Queues', stub: 'Как пакеты ждут своей отправки на каждом порту. Обычно здесь ничего не меняют.' },
    { id: 'queue-tree', label: 'Queue Tree', stub: 'Очереди деревом: общий канал делят на отделы, отделы — на виды трафика. Работает по меткам из Firewall > Mangle.' },
    { id: 'queue-types', label: 'Queue Types', stub: 'Правила, по которым очередь выбирает, чей пакет отпустить следующим. PCQ делит скорость поровну между адресами.' },
  ],
}
