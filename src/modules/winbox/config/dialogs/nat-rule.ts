import { addItem, findItem, nextId, updateItem } from '@/core/router/edit'
import { natRule } from '@/core/router/presets'
import type { NatRule } from '@/core/router/types'
import { parseRanges } from '@/shared/net/ip'
import { defineDialog } from '../../engine/define'
import { cleanMatcher, expected, isPorts, matcherError, matcherFields } from '../matcher'
import { plain } from '../options'

type NatDraft = Omit<NatRule, 'id'>

const toAddresses = (action: string) => ['src-nat', 'dst-nat', 'netmap'].includes(action)
const toPorts = (action: string) => action !== 'accept'

export const natRuleDialog = defineDialog<NatDraft>({
  id: 'nat-rule',
  title: (_draft, _ctx, itemId) => (itemId === null ? 'New NAT Rule' : 'NAT Rule <>'),
  collection: 'nat',
  about: 'Правило подмены адресов. На General говорим «какие пакеты», на Action — «что с ними сделать».',
  winbox4: 'Те же поля, но вкладки идут одной прокручиваемой страницей, а OK и Apply внизу.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: matcherFields<NatDraft>(
        plain('dstnat', 'srcnat'),
        'Когда подменять. srcnat — на выходе, меняем адрес отправителя. dstnat — на входе, меняем адрес получателя.',
      ),
    },
    { id: 'advanced', label: 'Advanced', stub: 'Списки адресов, метки, размер пакета. Для домашних задач не нужно.' },
    { id: 'extra', label: 'Extra', stub: 'Ограничения по времени и количеству, Dst. Address Type. Пригодится, когда базовые правила уже понятны.' },
    {
      id: 'action',
      label: 'Action',
      fields: [
        {
          kind: 'select',
          key: 'action',
          label: 'Action',
          options: () => plain('accept', 'dst-nat', 'masquerade', 'netmap', 'redirect', 'src-nat'),
          hint: 'Что сделать. masquerade — подставить текущий адрес роутера. dst-nat — перенаправить внутрь сети. accept — ничего не менять.',
        },
        { kind: 'divider', key: 'line-1' },
        { kind: 'check', key: 'log', label: 'Log', hint: 'Записывать каждое срабатывание в Log. Включают на время поиска ошибки.' },
        { kind: 'text', key: 'logPrefix', label: 'Log Prefix', optional: true, hint: 'Слово, по которому запись легко найти в журнале.' },
        { kind: 'divider', key: 'line-2' },
        { kind: 'text', key: 'toAddresses', label: 'To Addresses', optional: true, when: (d) => toAddresses(d.action), hint: 'На какой адрес заменить. Для проброса порта — внутренний адрес камеры или сервера.' },
        { kind: 'text', key: 'toPorts', label: 'To Ports', optional: true, when: (d) => toPorts(d.action), hint: 'На какой порт заменить. Для проброса — порт, который слушает само устройство.' },
      ],
    },
    { id: 'statistics', label: 'Statistics', stub: 'Сколько пакетов поймало правило. Счётчик растёт на единицу с каждым новым соединением, а не с каждым пакетом.' },
  ],
  create: (ctx) => {
    const { id: _id, ...draft } = natRule(ctx.config, { chain: 'dstnat' })
    return draft
  },
  load: (itemId, ctx) => {
    const rule = findItem(ctx.config, 'nat', itemId)
    if (!rule) return null
    const { id: _id, ...draft } = rule
    return draft
  },
  validate: (draft, _ctx, itemId) => {
    const what = itemId === null ? 'add New NAT Rule' : 'change NAT Rule <>'
    if (toAddresses(draft.action) && draft.toAddresses && parseRanges(draft.toAddresses) === null) return expected('To Addresses', 'ip address')
    if (toPorts(draft.action) && draft.toPorts && !isPorts(draft.toPorts)) return expected('To Ports', 'integer')
    // Отправителя меняют на выходе, получателя на входе. Точных слов RouterOS мы не видели, смысл отказа такой.
    if (['masquerade', 'src-nat'].includes(draft.action) && draft.chain !== 'srcnat') return `Couldn't ${what} - ${draft.action} action must be in srcnat chain (6)`
    if (['dst-nat', 'redirect'].includes(draft.action) && draft.chain !== 'dstnat') return `Couldn't ${what} - ${draft.action} action must be in dstnat chain (6)`
    return matcherError(draft, what)
  },
  save: (draft, ctx, itemId) => {
    // Поля, которых при таком Action на экране нет, в правило не попадают.
    const rule: NatDraft = { ...cleanMatcher(draft), toAddresses: toAddresses(draft.action) ? draft.toAddresses : '', toPorts: toPorts(draft.action) ? draft.toPorts : '' }
    if (itemId !== null) return { config: updateItem(ctx.config, 'nat', itemId, rule), itemId }
    const id = nextId(ctx.config, 'nat')
    return { config: addItem(ctx.config, 'nat', { ...rule, id }), itemId: id }
  },
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
