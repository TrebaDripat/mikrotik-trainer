import type { FilterRule, NatRule } from '@/core/router/types'
import { flowsOf } from '@/core/sim/flows'
import { worldOf } from '@/core/sim/world'
import { inCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { bang, matcherCells, matcherInvalid, matcherNote, RULE_COLUMNS } from '../matcher'
import type { Ctx, ListButton, Row, WbIcon, WindowDef } from '../../engine/types'
import { rate } from './torch'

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

/**
 * Буквы слева: S - ответ видели, A - разговор налажен, C - соединение подтверждено, s и d - кому подменили адрес.
 * Запрос, который Firewall выбросил или которому не нашлось маршрута, в таблицу не попадает. Ушедший на мёртвый шлюз попадает, но без S.
 */
function connectionRows(ctx: Ctx): Row[] {
  const { laptop } = ctx.runtime.hosts
  const gateway = ctx.runtime.addresses.find((item) => !item.dynamic && !item.disabled && item.ifaceId === laptop.serviceIfaceId && inCidr(laptop.address ?? '', item.address))?.address.split('/')[0]
  const admin: Row[] =
    laptop.problem === null && gateway
      ? [{ id: 'winbox', flags: 'SAC', cells: { src: `${laptop.address}:50122`, dst: `${gateway}:8291`, protocol: '6 (tcp)', timeout: '23:59:59', tcp: 'established', rate: '4.1 kbps/38.0 kbps' } }]
      : []
  const flows = flowsOf(worldOf(ctx.config, ctx.version)).filter((flow) => flow.state !== 'stuck')
  return [
    ...admin,
    ...flows.map((flow): Row => {
      const inside = `${flow.src}:${flow.srcPort}`
      const outside = `${flow.dst}:${flow.dstPort}`
      const letters = { works: 'SAC', 'answer-lost': 'SC', 'no-answer': 'C', astray: 'C', stuck: '' }[flow.state]
      const swapped = flow.inbound ? 'd' : flow.sentFrom !== null && flow.sentFrom !== flow.src ? 's' : ''
      const tcp = { works: 'established', 'answer-lost': 'syn-recv', 'no-answer': 'syn-sent', astray: 'syn-sent', stuck: '' }[flow.state]
      const [orig, repl] = flow.inbound ? [flow.down, flow.up] : [flow.up, flow.down]
      return {
        id: flow.id,
        flags: `${letters}${swapped}`,
        cells: {
          src: flow.inbound ? outside : inside,
          // Роутер помнит, куда стучались на самом деле: на его белый адрес и внешний порт.
          dst: flow.inbound ? `${PLAN.wanAddress}:${PLAN.forwardOuterPort}` : outside,
          protocol: flow.protocol === 'tcp' ? '6 (tcp)' : '17 (udp)',
          timeout: flow.state !== 'works' ? '00:00:04' : flow.protocol === 'tcp' ? '23:59:58' : '00:02:58',
          tcp: flow.protocol === 'tcp' ? tcp : '',
          rate: `${rate(orig)}/${rate(repl)}`,
        },
      }
    }),
  ]
}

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
      stub: 'Кто, куда и через какие порты сейчас разговаривает. Буквы слева: SACs — устройство вышло в интернет и получает ответы, SACd — гость снаружи зашёл через проброс порта. Нет буквы S — запрос ушёл, а ответа нет.',
      list: {
        columns: [
          // Букв здесь бывает четыре, а в общей колонке флагов места на три: последняя, самая важная, пропадала.
          { id: 'src', label: 'Src. Address', width: 146 },
          { id: 'dst', label: 'Dst. Address', width: 146 },
          { id: 'protocol', label: 'Protocol', width: 60 },
          { id: 'timeout', label: 'Timeout', width: 62 },
          { id: 'tcp', label: 'TCP State', width: 74 },
          { id: 'rate', label: 'Orig./Repl. Rate', width: 134 },
        ],
        rows: connectionRows,
        buttons: [{ id: 'tracking', label: 'Tracking', run: { stub: 'Настройки самой таблицы: включена ли она и через сколько забывать молчащие соединения. Без неё не работают ни NAT, ни правила для established.' } }],
        empty: 'Тетрадь роутера: кто, куда и через какие порты сейчас разговаривает. Пока пусто, через роутер никто не ходит.',
      },
    },
    { id: 'address-lists', label: 'Address Lists', stub: 'Списки адресов с именем. Вместо десяти правил с разными адресами пишут одно правило со списком.' },
    { id: 'layer7', label: 'Layer7 Protocols', stub: 'Поиск по содержимому пакетов. Сильно грузит роутер, а внутрь зашифрованных сайтов заглянуть не может.' },
  ],
}
