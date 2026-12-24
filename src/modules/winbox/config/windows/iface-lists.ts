import type { WindowDef } from '../../engine/types'
import { builtinLists } from '../iface-lists'

/** В меню этого окна нет: его открывает кнопка Lists на вкладке Interfaces > Interface List. */
export const ifaceListsWindow: WindowDef = {
  id: 'iface-lists',
  title: 'Interface Lists',
  size: { w: 440, h: 250 },
  about: 'Имена групп. Первые строки роутер держит сам: all — все интерфейсы, none — ни одного, dynamic — те, что появились сами.',
  diff: 'В v7 к встроенным добавился static: всё, что не dynamic.',
  winbox4: 'Кнопка Lists на вкладке Interface List стоит в полосе справа.',
  tabs: [
    {
      id: 'lists',
      label: 'Lists',
      list: {
        collection: 'ifaceLists',
        alwaysOn: true,
        add: { dialog: 'iface-list' },
        open: (rowId, { config }) => (config.ifaceLists.some((list) => list.id === rowId) ? { dialog: 'iface-list', itemId: rowId } : null),
        refuse: (rowId, operation, ctx) => (builtinLists(ctx).includes(rowId) ? `Couldn't ${operation} Interface List <${rowId}> - can not change builtin entry (6)` : null),
        columns: [
          { id: 'name', label: 'Name', width: 140 },
          { id: 'include', label: 'Include', width: 120 },
          { id: 'exclude', label: 'Exclude', width: 120 },
        ],
        rows: (ctx) => [
          ...builtinLists(ctx).map((name) => ({ id: name, icon: 'row-plain' as const, cells: { name } })),
          ...ctx.config.ifaceLists.map((list) => ({ id: list.id, comment: list.comment, icon: 'row-plain' as const, cells: { name: list.name } })),
        ],
      },
    },
  ],
}
