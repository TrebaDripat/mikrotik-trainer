import { addItem, findItem, updateItem } from '@/core/router/edit'
import type { IfaceList } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { builtinLists } from '../iface-lists'
import { itemTitle, nameError, newId } from '../records'

type ListDraft = Omit<IfaceList, 'id'>

/** Занятые имена: свои списки и встроенные. */
const taken = (ctx: Ctx) => [...ctx.config.ifaceLists, ...builtinLists(ctx).map((name) => ({ id: name, name }))]

export const ifaceListDialog = defineDialog<ListDraft>({
  id: 'iface-list',
  title: (_draft, ctx, itemId) => itemTitle('Interface List', taken(ctx), itemId),
  collection: 'ifaceLists',
  without: () => ['disable'],
  about: 'Имя для группы интерфейсов. Здесь только ярлык, а кто в группе, записывают на вкладке Interface List.',
  winbox4: 'Кнопка Lists стоит в полосе справа, поля те же.',
  tabs: [
    {
      id: 'list',
      label: 'List',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя списка. На заводской настройке их два: LAN — свои, WAN — провайдер. Большие и маленькие буквы роутер различает.' },
        { kind: 'closed', key: 'include', label: 'Include', hint: 'Взять в этот список всех из другого списка. Пригодится, когда списков станет много.' },
        { kind: 'closed', key: 'exclude', label: 'Exclude', hint: 'Выкинуть из списка тех, кто есть в другом.' },
      ],
    },
  ],
  create: () => ({ name: '', disabled: false, comment: '' }),
  load: (itemId, { config }) => {
    const list = findItem(config, 'ifaceLists', itemId)
    if (!list) return null
    const { id: _id, ...draft } = list
    return draft
  },
  validate: (draft, ctx, itemId) => nameError('Interface List', taken(ctx), itemId, draft.name),
  save: (draft, { config }, itemId) => {
    const list = { ...draft, name: draft.name.trim() }
    if (itemId !== null) return { config: updateItem(config, 'ifaceLists', itemId, list), itemId }
    const id = newId(config, 'iface-list')
    return { config: addItem(config, 'ifaceLists', { ...list, id }), itemId: id }
  },
})
