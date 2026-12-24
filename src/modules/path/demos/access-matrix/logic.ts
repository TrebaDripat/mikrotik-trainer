/** Кто к кому может пойти через роутер. Все сети уже разведены по VLAN, но роутер знает каждую и соединяет их сам. */
export type NetId = 'office' | 'guest' | 'camera' | 'admin'
export type GoalId = NetId | 'internet'

export const NETS: readonly { id: NetId; name: string }[] = [
  { id: 'office', name: 'Офис' },
  { id: 'guest', name: 'Гости' },
  { id: 'camera', name: 'Камеры' },
  { id: 'admin', name: 'Управление' },
]
export const GOALS: readonly { id: GoalId; name: string }[] = [...NETS, { id: 'internet', name: 'Интернет' }]

export type Cell = `${NetId}>${GoalId}`

/** Обычная раскладка для маленького офиса. */
export const USUAL: readonly Cell[] = ['office>guest', 'office>admin', 'guest>office', 'guest>camera', 'guest>admin', 'camera>office', 'camera>guest', 'camera>admin', 'camera>internet']

export interface Rule {
  does: 'accept' | 'drop'
  /** null - правило не про конкретную сеть. */
  from: NetId | null
  to: GoalId[]
  kind: 'replies' | 'pair' | 'outside'
}

/** Правила сверху вниз: сначала ответы, потом запреты по сетям, в конце чужие из интернета. */
export function rulesOf(denied: readonly Cell[]): Rule[] {
  const drops = NETS.flatMap(({ id }): Rule[] => {
    const to = GOALS.map((goal) => goal.id).filter((goal) => denied.includes(`${id}>${goal}`))
    return to.length ? [{ does: 'drop', from: id, to, kind: 'pair' }] : []
  })
  return [{ does: 'accept', from: null, to: [], kind: 'replies' }, ...drops, { does: 'drop', from: null, to: [], kind: 'outside' }]
}

export interface Verdict {
  passed: boolean
  /** Номер сработавшего правила с единицы. null - не подошло ни одно, и пакет прошёл. */
  rule: number | null
}

/** Первый пакет нового разговора: правило для ответов к нему не подходит. */
export function firstPacket(denied: readonly Cell[], from: NetId, to: GoalId): Verdict {
  const index = rulesOf(denied).findIndex((rule) => rule.kind === 'pair' && rule.from === from && rule.to.includes(to))
  return index < 0 ? { passed: true, rule: null } : { passed: false, rule: index + 1 }
}
