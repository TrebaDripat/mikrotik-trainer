import { ifaceName } from '@/core/router/edit'
import type { RuleMatcher } from '@/core/router/types'
import { networkOf, parseRanges } from '@/shared/net/ip'
import type { ColumnDef, Ctx, FieldDef, Option } from '../engine/types'
import { ifaceOptions } from './options'

/** Поля вкладки General, общие для правил NAT и Filter. */
const PROTOCOLS: Option[] = [
  { value: 'icmp', label: '1 (icmp)' },
  { value: 'tcp', label: '6 (tcp)' },
  { value: 'udp', label: '17 (udp)' },
  { value: 'gre', label: '47 (gre)' },
  { value: 'ipsec-esp', label: '50 (ipsec-esp)' },
]

const hasPorts = (rule: RuleMatcher) => rule.protocol === 'tcp' || rule.protocol === 'udp'

/** hints - свои пояснения вместо общих: в фильтре адрес и порт получателя уже подменены. */
export function matcherFields<D extends RuleMatcher>(chains: Option[], chainHint: string, hints: { dstAddress?: string; dstPort?: string } = {}): FieldDef<D>[] {
  const fields: FieldDef<RuleMatcher>[] = [
    { kind: 'select', key: 'chain', label: 'Chain', options: () => chains, hint: chainHint },
    { kind: 'text', key: 'srcAddress', label: 'Src. Address', optional: true, negate: true, hint: 'От кого пакет. Можно вписать адрес или целую сеть: 192.168.88.0/24. Пусто — от кого угодно.' },
    { kind: 'text', key: 'dstAddress', label: 'Dst. Address', optional: true, negate: true, hint: hints.dstAddress ?? 'Кому пакет. Пусто — кому угодно.' },
    { kind: 'divider', key: 'line-1' },
    { kind: 'select', key: 'protocol', label: 'Protocol', optional: true, negate: true, options: () => PROTOCOLS, hint: 'Вид трафика. Сайты и камеры — tcp, DNS и звонки — udp, ping — icmp, шифрованный груз IPsec — ipsec-esp. Пока протокол не выбран, поля портов серые.' },
    { kind: 'text', key: 'srcPort', label: 'Src. Port', optional: true, negate: true, readOnly: (d) => !hasPorts(d), hint: 'Порт отправителя. Почти всегда случайный, поэтому поле оставляют пустым.' },
    { kind: 'text', key: 'dstPort', label: 'Dst. Port', optional: true, negate: true, readOnly: (d) => !hasPorts(d), hint: hints.dstPort ?? 'Порт, на который пришёл пакет. У сайтов 80 и 443.' },
    { kind: 'closed', key: 'anyPort', label: 'Any. Port', hint: 'Сработает, если совпал порт отправителя или получателя. Нужен редко.' },
    { kind: 'select', key: 'inIfaceId', label: 'In. Interface', optional: true, negate: true, options: (ctx) => ifaceOptions(ctx), hint: 'Через какой интерфейс пакет вошёл в роутер. Если порт стоит в мосту, выбирай сам мост: правило на порт работать не будет.' },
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

// ---------- ошибки ----------

/** Так WinBox ругается на опечатку в поле, ещё не спрашивая роутер: Error in Gateway - ip address expected! */
export const expected = (label: string, what: string): string => `Error in ${label} - ${what} expected!`

/** Адрес в правиле: один, диапазон через дефис или сеть. У сети последние цифры нулевые: 192.168.88.0/24, а не .1/24. */
const isRuleAddress = (text: string) => (text.includes('/') ? networkOf(text) === text : !text.includes(',') && parseRanges(text) !== null)

const isPort = (text: string) => /^[0-9]{1,5}$/.test(text) && Number(text) <= 65535
/** «80», «80,443» или «8000-8010» */
export const isPorts = (text: string): boolean => text.split(',').every((piece) => piece.split('-').length <= 2 && piece.split('-').every(isPort))

/** Опечатки и несовместимые условия. Тексты про цепочки и интерфейсы - настоящие ответы RouterOS. */
export function matcherError(rule: RuleMatcher, what: string): string | null {
  if (rule.srcAddress && !isRuleAddress(rule.srcAddress)) return expected('Src. Address', 'ip address')
  if (rule.dstAddress && !isRuleAddress(rule.dstAddress)) return expected('Dst. Address', 'ip address')
  if (hasPorts(rule) && rule.srcPort && !isPorts(rule.srcPort)) return expected('Src. Port', 'integer')
  if (hasPorts(rule) && rule.dstPort && !isPorts(rule.dstPort)) return expected('Dst. Port', 'integer')
  const early = ['dstnat', 'input'].includes(rule.chain)
  const late = ['srcnat', 'output'].includes(rule.chain)
  if (late && rule.inIfaceId) return `Couldn't ${what} - incoming interface matching not possible in output and postrouting chains (6)`
  if (early && rule.outIfaceId) return `Couldn't ${what} - outgoing interface matching not possible in input and prerouting chains (6)`
  return null
}

/** Что WinBox отправит на роутер: серые порты и «!» у закрытых полей в правило не попадают. */
export function cleanMatcher<D extends RuleMatcher>(draft: D): D {
  const rule: D = hasPorts(draft) ? draft : { ...draft, srcPort: '', dstPort: '' }
  const filled = (key: string) => {
    const value = (rule as Record<string, unknown>)[key]
    return Array.isArray(value) ? value.length > 0 : Boolean(value)
  }
  return { ...rule, not: rule.not.filter(filled) }
}

// ---------- строка списка ----------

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

/** «!» перед значением: условие наоборот. */
export const bang = (rule: RuleMatcher, key: string, text: string): string => (text && rule.not.includes(key) ? `!${text}` : text)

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

/** id моста, в который воткнут интерфейс; null - интерфейс сам по себе. */
export const masterOf = (ctx: Ctx, ifaceId: string): string | null => ctx.runtime.bridgePorts.find((port) => port.ifaceId === ifaceId && !port.disabled)?.bridgeId ?? null

/** Правило на порт внутри моста RouterOS принимает, но не выполняет и сам пишет почему. Текст настоящий. */
export function matcherNote(rule: RuleMatcher, ctx: Ctx): string {
  const slave = [rule.inIfaceId, rule.outIfaceId].find((id) => masterOf(ctx, id) !== null)
  if (slave === undefined) return ''
  return `in/out-interface matcher not possible when interface (${ifaceName(ctx.config, slave)}) is slave - use master instead (${ifaceName(ctx.config, masterOf(ctx, slave) ?? '')})`
}

/** Правило есть, а работать не может: интерфейс удалён или спрятан в мост. WinBox красит такую строку красным. */
export const matcherInvalid = (rule: RuleMatcher, ctx: Ctx): boolean =>
  matcherNote(rule, ctx) !== '' || [rule.inIfaceId, rule.outIfaceId].some((id) => id !== '' && !ctx.config.ifaces.some((iface) => iface.id === id))
