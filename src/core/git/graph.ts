import { ancestors, branchOf, headId, stampOf, subjectOf, tipsOf, type Commits } from './history'
import { short } from './objects'
import type { GraphNode, Repo } from './types'

/** Слева направо по времени, но родитель всегда левее потомка. */
function timeline(commits: Commits): string[] {
  const placed = new Set<string>()
  const left = Object.values(commits)
  const order: string[] = []
  while (left.length > 0) {
    const ready = left.filter(({ parents }) => parents.every((id) => placed.has(id) || !commits[id]))
    const next = ready.reduce((a, b) => (stampOf(b) < stampOf(a) ? b : a), ready[0] ?? left[0]!)
    placed.add(next.id)
    order.push(next.id)
    left.splice(left.indexOf(next), 1)
  }
  return order
}

/**
 * Дорожка каждого коммита. main идёт прямо по нулевой, у каждой ветки своя, освободившиеся дорожки занимают снова.
 * Ветка держит дорожку от места, где отошла, и до слияния: поэтому линии не ложатся друг на друга.
 */
function lanesOf(repo: Repo, order: string[], live: Set<string>): Map<string, number> {
  const { commits, branches, tracking, tags } = repo
  const column = new Map(order.map((id, index) => [id, index]))
  const lanes = new Map<string, number>()
  const taken: [number, number][][] = []
  const free = (lane: number, from: number, to: number) => (taken[lane] ?? []).every(([start, end]) => to < start || from > end)
  /** Где в эту цепочку приходит слияние: до него дорожка занята линией. */
  const joins = new Map<string, number>()
  for (const id of order) for (const parent of commits[id]!.parents.slice(1)) joins.set(parent, column.get(id)! - 1)

  const chainOf = (tip: string | undefined) => {
    const chain: string[] = []
    for (let id = tip; id && commits[id] && !lanes.has(id); id = commits[id].parents[0]) chain.push(id)
    return chain
  }
  /** along - можно продолжить дорожку родителя: ветка сервера ушла вперёд или коммит потеряли. */
  const place = (tip: string | undefined, along: boolean) => {
    const chain = chainOf(tip)
    if (chain.length === 0) return
    const root = commits[chain.at(-1)!]!.parents[0]
    const from = root === undefined ? column.get(chain.at(-1)!)! : column.get(root)! + 1
    const to = Math.max(column.get(chain[0]!)!, joins.get(chain[0]!) ?? 0)
    const home = root === undefined ? null : lanes.get(root)!
    // Нулевая дорожка - для main и того, что его прямо продолжает; новой ветке нужна своя.
    let lane = home ?? 0
    const fits = () => free(lane, from, to) && (lane !== home || along)
    if (!fits()) for (lane = home === null ? 0 : 1; !fits(); ) lane++
    for (const id of chain) lanes.set(id, lane)
    ;(taken[lane] ??= []).push([from, to])
  }
  /** Чья работа началась раньше, та и ближе к main. */
  const inOrder = (tips: string[], along: boolean) => {
    const left = [...tips]
    const start = (tip: string) => column.get(chainOf(tip).at(-1) ?? tip)!
    while (left.length > 0) {
      const next = left.reduce((a, b) => (start(b) < start(a) ? b : a))
      place(next, along)
      left.splice(left.indexOf(next), 1)
    }
  }

  const { main, master, ...others } = branches
  place(main ?? master ?? Object.values(branches)[0] ?? headId(repo) ?? undefined, true)
  inOrder(Object.values(others), false)
  inOrder([...Object.values(tracking), ...Object.values(tags), headId(repo)].filter((id) => id !== null), true)
  // Ветку уже влили и удалили: до её коммитов доходят через второго родителя слияния.
  for (const id of [...order].reverse()) if (live.has(id)) place(id, false)
  const grown = new Set(order.flatMap((id) => (live.has(id) ? [] : commits[id]!.parents)))
  inOrder(order.filter((id) => !live.has(id) && !grown.has(id)), true)
  for (const id of [...order].reverse()) place(id, false)
  return lanes
}

/** История для картинки. */
export function graphOf(repo: Repo): GraphNode[] {
  const { commits, branches, tracking, tags } = repo
  const live = ancestors(commits, tipsOf(repo))
  const order = timeline(commits)
  const lanes = lanesOf(repo, order, live)
  const current = branchOf(repo)
  const here = headId(repo)
  const on = (refs: Record<string, string>, id: string) => Object.keys(refs).filter((name) => refs[name] === id).sort()
  return order.map((id, column) => ({
    id,
    short: short(id),
    message: subjectOf(commits[id]!.message),
    column,
    lane: lanes.get(id) ?? 0,
    parents: commits[id]!.parents,
    labels: [
      ...(current === null && here === id ? [{ text: 'HEAD', kind: 'head' as const, current: true }] : []),
      ...on(branches, id).sort((a, b) => Number(b === current) - Number(a === current)).map((text) => ({ text, kind: 'branch' as const, ...(text === current && { current: true }) })),
      ...on(tags, id).map((text) => ({ text, kind: 'tag' as const })),
      ...on(tracking, id).map((text) => ({ text, kind: 'remote' as const })),
    ],
    lost: !live.has(id),
  }))
}
