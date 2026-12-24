import { ifaceName } from '@/core/router/edit'
import type { NatRule, RuleMatcher } from '@/core/router/types'
import type { ColumnDef, Ctx, FieldDef, Option } from '../engine/types'
import { ifaceOptions } from './options'

/** Поля вкладки General, общие для правил NAT и Filter. */
export const PROTOCOLS: Option[] = [
  { value: 'icmp', label: '1 (icmp)' },
  { value: 'tcp', label: '6 (tcp)' },
  { value: 'udp', label: '17 (udp)' },
  { value: 'gre', label: '47 (gre)' },
]

const hasPorts = (rule: RuleMatcher) => rule.protocol === 'tcp' || rule.protocol === 'udp'

export function matcherFields<D extends RuleMatcher>(chains: Option[], chainHint: string): FieldDef<D>[] {
  const fields: FieldDef<RuleMatcher>[] = [
    { kind: 'select', key: 'chain', label: 'Chain', options: () => chains, hint: chainHint },
    { kind: 'text', key: 'srcAddress', label: 'Src. Address', optional: true, negate: true, hint: 'От кого пакет. Можно вписать адрес или целую сеть: 192.168.88.0/24. Пусто — от кого угодно.' },
    { kind: 'text', key: 'dstAddress', label: 'Dst. Address', optional: true, negate: true, hint: 'Кому пакет. Пусто — кому угодно.' },
    { kind: 'divider', key: 'line-1' },
    { kind: 'select', key: 'protocol', label: 'Protocol', optional: true, negate: true, options: () => PROTOCOLS, hint: 'Вид трафика. Сайты и камеры — tcp, DNS и звонки — udp, ping — icmp. Пока протокол не выбран, поля портов серые.' },
    { kind: 'text', key: 'srcPort', label: 'Src. Port', optional: true, negate: true, readOnly: (d) => !hasPorts(d), hint: 'Порт отправителя. Почти всегда случайный, поэтому поле оставляют пустым.' },
    { kind: 'text', key: 'dstPort', label: 'Dst. Port', optional: true, negate: true, readOnly: (d) => !hasPorts(d), hint: 'Порт, на который пришёл пакет. У сайтов 80 и 443.' },
    { kind: 'closed', key: 'anyPort', label: 'Any. Port', hint: 'Сработает, если совпал порт отправителя или получателя. Нужен редко.' },
    { kind: 'select', key: 'inIfaceId', label: 'In. Interface', optional: true, negate: true, options: (ctx) => ifaceOptions(ctx), hint: 'Через какой интерфейс пакет вошёл в роутер.' },
    { kind: 'select', key: 'outIfaceId', label: 'Out. Interface', optional: true, negate: true, options: (ctx) => ifaceOptions(ctx), hint: 'Через какой интерфейс пакет выйдет из роутера.' },
    { kind: 'divider', key: 'line-2' },
    { kind: 'closed', key: 'inIfaceList', label: 'In. Interface List', hint: 'То же, что In. Interface, но сразу группа интерфейсов. На заводской конфигурации здесь стоит список WAN или LAN.' },
    { kind: 'closed', key: 'outIfaceList', label: 'Out. Interface List', hint: 'То же, что Out. Interface, но группой. Заводское правило masquerade использует список WAN.' },
    { kind: 'divider', key: 'line-3' },
    { kind: 'closed', key: 'packetMark', label: 'Packet Mark', hint: 'Метка, которую поставили в Mangle. Нужна для приоритетов и ограничения скорости.' },
    { kind: 'closed', key: 'connectionMark', label: 'Connection Mark', hint: 'Метка целого соединения из Mangle.' },
    { kind: 'closed', key: 'routingMark', label: 'Routing Mark', hint: 'Метка «этот трафик идёт по другой таблице маршрутов». Нужна при двух провайдерах.' },
    { kind: 'closed', key: 'routingTable', label: 'Routing Table', versions: ['v6'], hint: 'Таблица маршрутов, по которой пошёл пакет.' },
    { kind: 'divider', key: 'line-4' },
    { kind: 'closed', key: 'connectionType', label: 'Connection Type', hint: 'Особые соединения (ftp, sip), которые роутер умеет распознавать сам.' },
  ]
  return fields as unknown as FieldDef<D>[]
}

/** Ошибки, которые RouterOS выдаёт за несовместимые условия. Тексты настоящие. */
export function matcherError(rule: RuleMatcher, what: string): string | null {
  const early = ['dstnat', 'input'].includes(rule.chain)
  const late = ['srcnat', 'output'].includes(rule.chain)
  if (late && rule.inIfaceId) return `Couldn't ${what} - incoming interface matching not possible in output and postrouting chains (6)`
  if (early && rule.outIfaceId) return `Couldn't ${what} - outgoing interface matching not possible in input and prerouting chains (6)`
  return null
}

/** Колонки, одинаковые на вкладках Filter Rules и NAT. */
export const RULE_COLUMNS: ColumnDef[] = [
  { id: 'n', label: '#', width: 34, align: 'right' },
  { id: 'action', label: 'Action', width: 118 },
  { id: 'chain', label: 'Chain', width: 62 },
  { id: 'srcAddress', label: 'Src. Address', width: 100 },
  { id: 'dstAddress', label: 'Dst. Address', width: 100 },
  { id: 'protocol', label: 'Protocol', width: 58 },
  { id: 'srcPort', label: 'Src. Port', width: 58 },
  { id: 'dstPort', label: 'Dst. Port', width: 58 },
  { id: 'inIface', label: 'In. Interface', width: 88 },
  { id: 'outIface', label: 'Out. Interface', width: 88 },
  { id: 'bytes', label: 'Bytes', width: 58, align: 'right' },
  { id: 'packets', label: 'Packets', width: 58, align: 'right' },
]

const bang = (rule: RuleMatcher, key: string, text: string) => (text && rule.not.includes(key) ? `!${text}` : text)

export function matcherCells(rule: RuleMatcher, index: number, ctx: Ctx): Record<string, string> {
  return {
    n: String(index),
    chain: rule.chain,
    srcAddress: bang(rule, 'srcAddress', rule.srcAddress),
    dstAddress: bang(rule, 'dstAddress', rule.dstAddress),
    protocol: bang(rule, 'protocol', PROTOCOLS.find((item) => item.value === rule.protocol)?.label ?? ''),
    srcPort: bang(rule, 'srcPort', rule.srcPort),
    dstPort: bang(rule, 'dstPort', rule.dstPort),
    inIface: bang(rule, 'inIfaceId', ifaceName(ctx.config, rule.inIfaceId)),
    outIface: bang(rule, 'outIfaceId', ifaceName(ctx.config, rule.outIfaceId)),
    bytes: '0 B',
    packets: '0',
  }
}

/** Правило ссылается на удалённый интерфейс: WinBox красит такую строку красным. */
export const matcherInvalid = (rule: RuleMatcher | NatRule, ctx: Ctx): boolean =>
  [rule.inIfaceId, rule.outIfaceId].some((id) => id !== '' && !ctx.config.ifaces.some((iface) => iface.id === id))
