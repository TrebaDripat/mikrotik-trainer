import type { FilterRule, NatRule } from '@/core/router/types'
import { bang, matcherCells, matcherInvalid, matcherNote, RULE_COLUMNS } from '../matcher'
import type { Ctx, ListButton, Row, WbIcon, WindowDef } from '../../engine/types'

const COUNTERS: ListButton[] = [
  { id: 'reset-counters', label: 'Reset Counters', needsRow: true, run: { stub: 'Обнуляет счётчик выбранного правила. Удобно, чтобы проверить, срабатывает ли оно: обнулил, попробовал, посмотрел.' } },
  { id: 'reset-all-counters', label: 'Reset All Counters', run: { stub: 'Обнуляет счётчики всех правил в этой таблице.' } },
]

function ruleRow(rule: NatRule | FilterRule, index: number, icon: WbIcon, ctx: Ctx): Row {
  const invalid = !rule.disabled && matcherInvalid(rule, ctx)
  return {
    id: rule.id,
    flags: rule.disabled ? 'X' : invalid ? 'I' : '',
    comment: [rule.comment, invalid ? matcherNote(rule, ctx) : ''].filter(Boolean).join('; '),
    disabled: rule.disabled,
    invalid,
    icon,
    cells: { ...matcherCells(rule, index, ctx), action: rule.action },
  }
}

const filterIcon = (action: FilterRule['action']): WbIcon => (action === 'accept' ? 'row-accept' : action === 'drop' || action === 'reject' ? 'row-drop' : 'row-plain')

export const firewallWindow: WindowDef = {
  id: 'firewall',
  title: 'Firewall',
  // Высота на восемь правил с подписями: при перетаскивании обе строки должны быть на виду.
  size: { w: 900, h: 460 },
  about: 'Здесь решают, что пропустить (Filter Rules) и какие адреса подменить (NAT). Правила читаются сверху вниз, срабатывает первое подходящее.',
  winbox4: 'То же место: IP > Firewall. Вместо синего плюса — кнопка New.',
  tabs: [
    {
      id: 'filter',
      label: 'Filter Rules',
      list: {
        collection: 'filter',
        reorder: true,
        add: { dialog: 'filter-rule' },
        open: (rowId) => ({ dialog: 'filter-rule', itemId: rowId }),
        columns: [...RULE_COLUMNS, { id: 'state', label: 'Connection State', width: 170 }, { id: 'natState', label: 'Connection NAT State', width: 130 }],
        rows: (ctx) =>
          ctx.config.filter.map((rule, index) => {
            const row = ruleRow(rule, index, filterIcon(rule.action), ctx)
            return { ...row, cells: { ...row.cells, state: bang(rule, 'connectionState', rule.connectionState.join(',')), natState: bang(rule, 'connectionNatState', rule.connectionNatState.join(',')) } }
          }),
        buttons: COUNTERS,
        empty: 'Пока пусто, а всё, чему не нашлось правила, роутер пропускает. Значит, дверь открыта всем.',
      },
    },
    {
      id: 'nat',
      label: 'NAT',
      list: {
        collection: 'nat',
        reorder: true,
        add: { dialog: 'nat-rule' },
        open: (rowId) => ({ dialog: 'nat-rule', itemId: rowId }),
        columns: RULE_COLUMNS,
        rows: (ctx) => ctx.config.nat.map((rule, index) => ruleRow(rule, index, 'row-nat', ctx)),
        buttons: COUNTERS,
        empty: 'Пока пусто: роутер никому не подменяет адреса, поэтому из локальной сети в интернет не выйти.',
      },
    },
    { id: 'mangle', label: 'Mangle', stub: 'Ставит на пакеты метки. Сам никого не останавливает: метки читают очереди скорости и маршруты для двух провайдеров.' },
    { id: 'raw', label: 'Raw', stub: 'Самый ранний фильтр: стоит раньше таблицы соединений. Им отбивают мусорный трафик, чтобы не тратить на него силы роутера.' },
    { id: 'service-ports', label: 'Service Ports', stub: 'Помощники для протоколов, которым мешает подмена адресов: ftp, sip, pptp. Если у интернет-телефона пропадает звук, пробуют выключить sip.' },
    {
      id: 'connections',
      label: 'Connections',
      stub: 'Тетрадь роутера: кто, куда и через какие порты сейчас разговаривает. Буквы слева читаются так: SACs — устройство из дома вышло в интернет и получает ответы, SACd — гость снаружи зашёл через проброс порта, и ему отвечают.',
    },
    { id: 'address-lists', label: 'Address Lists', stub: 'Списки адресов с именем. Вместо десяти правил с разными адресами пишут одно правило со списком.' },
    { id: 'layer7', label: 'Layer7 Protocols', stub: 'Поиск по содержимому пакетов. Сильно грузит роутер, а внутрь зашифрованных сайтов заглянуть не может.' },
  ],
}
