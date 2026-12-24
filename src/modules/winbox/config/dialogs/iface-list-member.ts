import { addItem, findItem, ifaceName, updateItem } from '@/core/router/edit'
import type { IfaceListMember } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { ifaceOptions } from '../options'
import { byName, nameOf, newId } from '../records'

type MemberDraft = Omit<IfaceListMember, 'id'>

const title = ({ config }: Ctx, itemId: string | null) => {
  const member = itemId === null ? undefined : findItem(config, 'ifaceListMembers', itemId)
  return member ? `Interface List Member <${nameOf(config.ifaceLists, member.listId)}/${ifaceName(config, member.ifaceId)}>` : 'New Interface List Member'
}

export const ifaceListMemberDialog = defineDialog<MemberDraft>({
  id: 'iface-list-member',
  title: (_draft, ctx, itemId) => title(ctx, itemId),
  collection: 'ifaceListMembers',
  about: 'Одна запись — один интерфейс в одном списке.',
  winbox4: 'То же место: Interfaces, вкладка Interface List, кнопка New.',
  tabs: [
    {
      id: 'member',
      label: 'Member',
      fields: [
        { kind: 'select', key: 'listId', label: 'List', options: ({ config }) => byName(config.ifaceLists), hint: 'В какой список записать. Нужного нет — сначала создай его кнопкой Lists.' },
        { kind: 'select', key: 'ifaceId', label: 'Interface', options: (ctx) => ifaceOptions(ctx), hint: 'Кого записать. Если порты собраны в мост, записывают сам мост, а не его порты.' },
      ],
    },
  ],
  create: () => ({ listId: '', ifaceId: '', disabled: false, comment: '' }),
  load: (itemId, { config }) => {
    const member = findItem(config, 'ifaceListMembers', itemId)
    if (!member) return null
    const { id: _id, ...draft } = member
    return draft
  },
  validate: (draft, ctx, itemId) => {
    const what = `${itemId === null ? 'add' : 'change'} ${title(ctx, itemId)}`
    if (draft.listId === '') return `Couldn't ${what} - missing value(s) of argument(s) list (6)`
    if (draft.ifaceId === '') return `Couldn't ${what} - missing value(s) of argument(s) interface (6)`
    const twin = ctx.config.ifaceListMembers.some((member) => member.id !== itemId && member.listId === draft.listId && member.ifaceId === draft.ifaceId)
    return twin ? `Couldn't ${what} - already have such entry (6)` : null
  },
  save: (draft, { config }, itemId) => {
    if (itemId !== null) return { config: updateItem(config, 'ifaceListMembers', itemId, draft), itemId }
    const id = newId(config, 'iface-list-member')
    return { config: addItem(config, 'ifaceListMembers', { ...draft, id }), itemId: id }
  },
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
