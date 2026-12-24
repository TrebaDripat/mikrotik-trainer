import { addItem, findItem, ifaceName, nextId, parseVlanIds, updateItem } from '@/core/router/edit'
import type { BridgeVlan } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import type { Ctx, Option } from '../../engine/types'
import { expected } from '../matcher'
import { ifaceOptions } from '../options'
import { outOfRange } from '../records'

type BridgeVlanDraft = Pick<BridgeVlan, 'bridgeId' | 'vlanIds' | 'tagged' | 'untagged' | 'disabled'>

const bridges = (ctx: Ctx) => ifaceOptions(ctx, (iface) => iface.kind === 'bridge')
/** В Tagged и Untagged выбирают сам мост и порты, которые в него включены. */
const members = (ctx: Ctx, { bridgeId }: BridgeVlanDraft): Option[] =>
  ifaceOptions(ctx, (iface) => iface.id === bridgeId || ctx.runtime.bridgePorts.some((port) => port.bridgeId === bridgeId && port.ifaceId === iface.id))
const rowById = (itemId: string | null, ctx: Ctx) => ctx.runtime.bridgeVlans.find((row) => row.id === itemId)
const title = (ctx: Ctx, itemId: string | null) => (itemId === null ? 'New Bridge VLAN' : `Bridge VLAN <${rowById(itemId, ctx)?.vlanIds ?? ''}>`)
const names = (ids: string[] | undefined, ctx: Ctx) => (ids ?? []).map((id) => ifaceName(ctx.config, id)).join(', ')

export const bridgeVlanDialog = defineDialog<BridgeVlanDraft>({
  id: 'bridge-vlan',
  title: (_draft, ctx, itemId) => title(ctx, itemId),
  collection: 'bridgeVlans',
  about: 'Кого пускать в этот VLAN: через какие порты кадры выходят с меткой, а через какие — без неё. Работает, только когда на мосту включён VLAN Filtering.',
  winbox4: 'Те же поля. Закрытые открываются кнопкой «+».',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'select', key: 'bridgeId', label: 'Bridge', options: bridges, hint: 'Для какого моста эта запись.' },
        { kind: 'text', key: 'vlanIds', label: 'VLAN IDs', hint: 'Номер метки, например 20. Можно вписать несколько через запятую, но проще держать по одному номеру на запись.' },
        {
          kind: 'multi',
          key: 'tagged',
          label: 'Tagged',
          options: members,
          hint: 'Где кадры идут с меткой: кабель к другому свитчу или к точке доступа. Сюда же вписывают сам мост: иначе VLAN не дойдёт до роутера, и устройства в нём останутся без адреса и интернета.',
        },
        {
          kind: 'multi',
          key: 'untagged',
          label: 'Untagged',
          options: members,
          hint: 'Где метку снимают на выходе: порты обычных компьютеров, камер, принтеров. Порт с таким же PVID мост добавит сюда сам. Один порт не пишут и в Tagged, и в Untagged.',
        },
        { kind: 'info', key: 'currentTagged', label: 'Current Tagged', value: (_draft, ctx, itemId) => names(rowById(itemId, ctx)?.currentTagged, ctx), hint: 'Кто с меткой прямо сейчас. Заполняет сам роутер.' },
        { kind: 'info', key: 'currentUntagged', label: 'Current Untagged', value: (_draft, ctx, itemId) => names(rowById(itemId, ctx)?.currentUntagged, ctx), hint: 'Кто без метки прямо сейчас. Заполняет сам роутер, сюда попадают и порты с таким же PVID.' },
      ],
    },
  ],
  create: (ctx) => ({ bridgeId: bridges(ctx)[0]?.value ?? '', vlanIds: '', tagged: [], untagged: [], disabled: false }),
  load: (itemId, ctx) => {
    const own = findItem(ctx.config, 'bridgeVlans', itemId)
    if (own) return { bridgeId: own.bridgeId, vlanIds: own.vlanIds, tagged: own.tagged, untagged: own.untagged, disabled: own.disabled }
    const row = rowById(itemId, ctx)
    return row ? { bridgeId: row.bridgeId, vlanIds: row.vlanIds, tagged: row.currentTagged, untagged: row.currentUntagged, disabled: false } : null
  },
  locked: (itemId, ctx) => !findItem(ctx.config, 'bridgeVlans', itemId),
  validate: (draft, ctx, itemId) => {
    const what = `${itemId === null ? 'add' : 'change'} ${title(ctx, itemId)}`
    if (draft.bridgeId === '') return `Couldn't ${what} - missing value(s) of argument(s) bridge (6)`
    const ids = parseVlanIds(draft.vlanIds)
    if (!ids) return /^[0-9, -]+$/.test(draft.vlanIds) ? outOfRange('VLAN IDs', what) : expected('VLAN IDs', 'integer')
    // v6 и ранние v7 разрешали две записи с одним номером, свежие v7 - нет.
    const twice = ctx.version === 'v7' && ctx.config.bridgeVlans.some((row) => row.id !== itemId && row.bridgeId === draft.bridgeId && parseVlanIds(row.vlanIds)?.some((id) => ids.includes(id)))
    return twice ? `Couldn't ${what} - vlan already added (6)` : null
  },
  save: (draft, ctx, itemId) => {
    // Пустые строки остаются, если нажать стрелку и ничего не выбрать.
    const fields = { bridgeId: draft.bridgeId, vlanIds: draft.vlanIds.trim(), tagged: draft.tagged.filter(Boolean), untagged: draft.untagged.filter(Boolean) }
    if (itemId !== null) return { config: updateItem(ctx.config, 'bridgeVlans', itemId, fields), itemId }
    const id = nextId(ctx.config, 'bridgeVlans', 'bridge-vlan')
    return { config: addItem(ctx.config, 'bridgeVlans', { ...fields, id, disabled: draft.disabled, comment: '' }), itemId: id }
  },
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
