import { addItem, findItem, nextId, updateItem } from '@/core/router/edit'
import { filterRule } from '@/core/router/presets'
import type { FilterRule } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { cleanMatcher, matcherError, matcherFields } from '../matcher'
import { plain } from '../options'

type FilterDraft = Omit<FilterRule, 'id'>

const STATES = plain('invalid', 'established', 'related', 'new', 'untracked')
const NAT_STATES = plain('srcnat', 'dstnat')

export const filterRuleDialog = defineDialog<FilterDraft>({
  id: 'filter-rule',
  title: (_draft, _ctx, itemId) => (itemId === null ? 'New Firewall Rule' : 'Firewall Rule <>'),
  collection: 'filter',
  about: 'Правило «пустить или не пустить». На General описываем пакет, на Action решаем, что с ним будет.',
  winbox4: 'Те же поля, но вкладки идут одной прокручиваемой страницей, а OK и Apply внизу.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        ...matcherFields<FilterDraft>(plain('forward', 'input', 'output'), 'Куда идёт пакет. input — самому роутеру. forward — сквозь роутер, из одной сети в другую. output — от самого роутера.', {
          dstAddress: 'Кому пакет. У проброшенного пакета здесь уже внутренний адрес: NAT подменил его раньше. Пусто — кому угодно.',
          dstPort: 'Порт получателя. У проброшенного пакета здесь уже внутренний порт: роутер сначала переклеивает адрес, потом проверяет.',
        }),
        { kind: 'checks', key: 'connectionState', label: 'Connection State', optional: true, negate: true, options: STATES, hint: 'На каком этапе разговор. new — первый пакет, established — разговор уже идёт, related — помощник идущего разговора, invalid — ни к одному не подходит, untracked — роутер за ним не следит.' },
        { kind: 'checks', key: 'connectionNatState', label: 'Connection NAT State', optional: true, negate: true, options: NAT_STATES, hint: 'Подменяли ли у соединения адрес. dstnat — оно пришло через проброс порта, srcnat — уходит наружу через masquerade.' },
      ],
    },
    {
      id: 'advanced',
      label: 'Advanced',
      fields: [
        { kind: 'closed', key: 'srcAddressList', label: 'Src. Address List', hint: 'Отправитель из списка на вкладке Address Lists. Удобно, когда адресов десяток, а правило нужно одно.' },
        { kind: 'closed', key: 'dstAddressList', label: 'Dst. Address List', hint: 'То же для получателя: список адресов вместо одного.' },
        {
          kind: 'select',
          key: 'ipsecPolicy',
          label: 'IPsec Policy',
          optional: true,
          options: () => plain('in ipsec', 'in none', 'out ipsec', 'out none'),
          hint: 'Ехал ли пакет внутри шифрования IPsec. in ipsec — пришёл зашифрованным, in none — пришёл открытым. На живом роутере это два списка рядом: направление и ipsec или none.',
        },
        { kind: 'closed', key: 'packetSize', label: 'Packet Size', hint: 'Правило только для пакетов такого размера. Нужно редко.' },
      ],
    },
    { id: 'extra', label: 'Extra', stub: 'Ограничения по времени и количеству. Пригодится, когда базовые правила уже понятны.' },
    {
      id: 'action',
      label: 'Action',
      fields: [
        {
          kind: 'select',
          key: 'action',
          label: 'Action',
          options: () => plain('accept', 'drop', 'fasttrack connection', 'log', 'reject'),
          hint: 'Что сделать. accept — пропустить. drop — молча выбросить. reject — выбросить и сказать об этом отправителю. log — записать в журнал и читать правила дальше. fasttrack connection — пустить соединение короткой дорогой.',
        },
        { kind: 'divider', key: 'line-1' },
        { kind: 'check', key: 'log', label: 'Log', hint: 'Записывать каждое срабатывание в Log. Включают на время поиска ошибки.' },
        { kind: 'text', key: 'logPrefix', label: 'Log Prefix', optional: true, hint: 'Слово, по которому запись легко найти в журнале.' },
        { kind: 'divider', key: 'line-2' },
        { kind: 'info', key: 'rejectWith', label: 'Reject With', when: (d) => d.action === 'reject', value: () => 'icmp network unreachable', hint: 'Каким ответом сообщить отправителю об отказе.' },
      ],
    },
    { id: 'statistics', label: 'Statistics', stub: 'Сколько пакетов поймало правило. Ноль сразу после попытки значит, что до правила никто не дошёл или условие не совпало.' },
  ],
  create: (ctx) => {
    const { id: _id, ...draft } = filterRule(ctx.config, {})
    return draft
  },
  load: (itemId, ctx) => {
    const rule = findItem(ctx.config, 'filter', itemId)
    if (!rule) return null
    const { id: _id, ...draft } = rule
    return draft
  },
  validate: (draft, _ctx, itemId) => matcherError(draft, itemId === null ? 'add New Firewall Rule' : 'change Firewall Rule <>'),
  save: (draft, ctx, itemId) => {
    // Открыли IPsec Policy и закрыли обратно: такого условия в правиле нет.
    const rule = { ...cleanMatcher(draft), ipsecPolicy: draft.ipsecPolicy || undefined }
    if (itemId !== null) return { config: updateItem(ctx.config, 'filter', itemId, rule), itemId }
    const id = nextId(ctx.config, 'filter')
    return { config: addItem(ctx.config, 'filter', { ...rule, id }), itemId: id }
  },
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
