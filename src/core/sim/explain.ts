import { ifaceName } from '@/core/router/edit'
import type { Item } from '@/core/router/types'
import { misses, type AnyRule, type Chain, type Packet, type RuleField } from './rules'
import { isBridged, type World } from './world'

const PROTOCOL: Record<string, string> = { icmp: '1 (icmp)', tcp: '6 (tcp)', udp: '17 (udp)', gre: '47 (gre)', 'ipsec-esp': '50 (ipsec-esp)' }

/** Как правило видно в списке WinBox: номер из колонки # и комментарий. */
export const ruleName = (rules: readonly Item[], rule: Item): string => `правило #${rules.indexOf(rule)}${rule.comment && ` «${rule.comment}»`}`

/** Одно поле правила, которое не совпало с пакетом: что в нём стоит и что нужно. */
function describeMiss(world: World, rule: AnyRule, field: RuleField, chain: Chain, packet: Packet): string {
  const bang = rule.not.includes(field) ? '!' : ''
  const iface = (id: string) => ifaceName(world.config, id)
  // После dst-nat на пакете уже внутренний адрес и порт: на этом спотыкаются чаще всего.
  const translated = packet.natState.includes('dstnat')
  switch (field) {
    case 'chain':
      return `Chain — ${rule.chain}, а этот пакет идёт через ${chain}`
    case 'inIfaceId':
    case 'outIfaceId': {
      const incoming = field === 'inIfaceId'
      const label = incoming ? 'In. Interface' : 'Out. Interface'
      const actual = iface(incoming ? packet.inIfaceId : packet.outIfaceId)
      if (isBridged(world, rule[field])) return `${label} — ${iface(rule[field])}, но это порт внутри моста. Поставь ${actual}`
      return `${label} — ${bang}${iface(rule[field])}, а пакет ${incoming ? 'входит' : 'выходит'} через ${actual}`
    }
    case 'protocol':
      return `Protocol — ${bang}${PROTOCOL[rule.protocol]}, а нужен ${PROTOCOL[packet.protocol]}`
    case 'dstPort':
      return `Dst. Port — ${bang}${rule.dstPort}, а ${translated ? 'после подмены на пакете порт' : 'пакет идёт на порт'} ${packet.dstPort}`
    case 'dstAddress':
      return `Dst. Address — ${bang}${rule.dstAddress}, а ${translated ? 'после подмены на пакете' : 'пакет идёт на'} ${packet.dst}`
    case 'srcPort':
      return 'Src. Port заполнен, а у отправителя порт случайный. Очисти это поле'
    case 'srcAddress':
      return `Src. Address — ${bang}${rule.srcAddress}, а пакет идёт от ${packet.src}`
    case 'connectionState':
      return `Connection State не подходит: у этого пакета он ${packet.state}`
    case 'ipsecPolicy':
      return `IPsec Policy — ${('ipsecPolicy' in rule && rule.ipsecPolicy) || 'пусто'}, а этот пакет ${packet.ipsec ? 'пришёл внутри IPsec' : 'IPsec не защищён'}`
    case 'connectionNatState':
      return `Connection NAT State не подходит: у этого пакета ${packet.natState.join(', ') || 'подмены ещё не было'}`
  }
}

export interface Attempt {
  list: 'NAT' | 'Filter Rules'
  chain: Chain
  packet: Packet
  /** Похоже ли правило на то, которое ученик писал для этого пакета. */
  meant: (rule: AnyRule) => boolean
  /** Правило, которое сработало вместо него. */
  winner: AnyRule | null
}

/**
 * Находит правило, которое ученик, похоже, писал именно для этого пакета, и говорит, почему оно не сработало.
 * null - такого правила нет, его надо создать.
 */
export function whyNotFired(world: World, { list, chain, packet, meant, winner }: Attempt): string | null {
  const rules: AnyRule[] = list === 'NAT' ? world.config.nat : world.config.filter
  const [nearest] = rules
    .filter(meant)
    .map((rule) => ({ rule, wrong: misses(rule, chain, packet, world) }))
    .sort((a, b) => a.wrong.length + Number(a.rule.disabled) - b.wrong.length - Number(b.rule.disabled))
  if (!nearest) return null
  const path = `IP > Firewall > ${list}`
  const number = `#${rules.indexOf(nearest.rule)}`
  const [field] = nearest.wrong
  if (field) return `${path}, правило ${number}: ${describeMiss(world, nearest.rule, field, chain, packet)}.`
  if (nearest.rule.disabled) return `${path}: правило ${number} выключено. Выдели его и нажми синюю галочку.`
  return winner ? `${path}: правило #${rules.indexOf(winner)} срабатывает раньше. Перетащи ${number} выше него.` : null
}
