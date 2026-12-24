import type { Commit, Files, Repo } from './types'

/** Вопросы к истории: где стоим, кто чей предок, в каком порядке показывать. Ничего не меняет. */
export type Commits = Record<string, Commit>

export const headId = (repo: Repo): string | null => ('branch' in repo.head ? (repo.branches[repo.head.branch] ?? null) : repo.head.commit)
/** Ветка, на которой стоят; null - HEAD смотрит прямо на коммит. */
export const branchOf = (repo: Repo): string | null => ('branch' in repo.head ? repo.head.branch : null)

export const filesAt = (repo: Repo, id: string | null | undefined): Files => (id ? (repo.commits[id]?.files ?? {}) : {})
export const headFiles = (repo: Repo): Files => filesAt(repo, headId(repo))

/** Первый абзац подписи одной строкой: его показывают все списки. */
export const subjectOf = (message: string): string => message.split('\n\n')[0]!.replaceAll('\n', ' ')
/** Когда коммит записали: по этому времени git log ставит коммиты по порядку. */
export const stampOf = (commit: Commit): number => commit.committedAt ?? commit.at

/** Коммиты, до которых можно дойти от этих, вместе с ними самими. */
export function ancestors(commits: Commits, from: Iterable<string | null | undefined>): Set<string> {
  const seen = new Set<string>()
  const queue = [...from]
  while (queue.length > 0) {
    const id = queue.pop()
    if (!id || seen.has(id) || !commits[id]) continue
    seen.add(id)
    queue.push(...commits[id].parents)
  }
  return seen
}

/** Последний общий предок: отсюда разошлись две истории. */
export function mergeBase(commits: Commits, a: string, b: string): string | null {
  const mine = ancestors(commits, [a])
  const common = [...ancestors(commits, [b])].filter((id) => mine.has(id))
  const older = ancestors(commits, common.flatMap((id) => commits[id]!.parents))
  return common.filter((id) => !older.has(id)).sort((x, y) => stampOf(commits[y]!) - stampOf(commits[x]!))[0] ?? null
}

/** Сколько коммитов есть только у первой стороны и сколько только у второй. */
export function aheadBehind(commits: Commits, a: string, b: string): [number, number] {
  const mine = ancestors(commits, [a])
  const theirs = ancestors(commits, [b])
  return [[...mine].filter((id) => !theirs.has(id)).length, [...theirs].filter((id) => !mine.has(id)).length]
}

export type RefKind = 'branch' | 'remote' | 'tag'
/** Все метки по алфавиту полных имён: ветки, ветки сервера, теги. */
export function refsOf(repo: Repo): { text: string; kind: RefKind; id: string }[] {
  const list = (kind: RefKind, refs: Record<string, string>) => Object.keys(refs).sort().map((text) => ({ text, kind, id: refs[text]! }))
  const remotes = repo.remoteHead && repo.tracking[repo.remoteHead] ? { ...repo.tracking, [`${repo.remoteHead.split('/')[0]}/HEAD`]: repo.tracking[repo.remoteHead]! } : repo.tracking
  return [...list('branch', repo.branches), ...list('remote', remotes), ...list('tag', repo.tags)]
}

/** Всё, что держит историю: от этих коммитов её ещё видно. */
export const tipsOf = (repo: Repo): string[] => [...refsOf(repo).map(({ id }) => id), headId(repo)].filter((id) => id !== null)

/** Свежие впереди, как в git log. Коммит встаёт в очередь только после своего потомка. hidden - чего не показывать. */
export function walk(commits: Commits, starts: string[], hidden: Set<string> = new Set()): Commit[] {
  const queue: Commit[] = []
  const seen = new Set(hidden)
  const add = (id: string) => {
    const commit = commits[id]
    if (!commit || seen.has(id)) return
    seen.add(id)
    const at = queue.findIndex((other) => stampOf(other) < stampOf(commit))
    queue.splice(at < 0 ? queue.length : at, 0, commit)
  }
  starts.forEach(add)
  const shown: Commit[] = []
  while (queue.length > 0) {
    const commit = queue.shift()!
    shown.push(commit)
    commit.parents.forEach(add)
  }
  return shown
}

/** Порядок для --graph: ветка идёт куском, а родитель ждёт всех своих потомков. Так же сортирует настоящий git. */
export function topo(list: Commit[], parentsOf: (commit: Commit) => string[]): Commit[] {
  const byId = new Map(list.map((commit) => [commit.id, commit]))
  const waits = new Map<string, number>()
  for (const commit of list) for (const id of parentsOf(commit)) waits.set(id, (waits.get(id) ?? 0) + 1)
  const stack = list.filter((commit) => !waits.has(commit.id)).reverse()
  const shown: Commit[] = []
  while (stack.length > 0) {
    const commit = stack.pop()!
    shown.push(commit)
    for (const id of parentsOf(commit)) {
      const left = waits.get(id)! - 1
      waits.set(id, left)
      if (left === 0 && byId.has(id)) stack.push(byId.get(id)!)
    }
  }
  return shown
}

/** Отрезать начало имени, которое git понимает и без него: refs/heads/main - это main. */
const plainRef = (name: string) => name.replace(/^(refs\/)?(heads|tags|remotes)\//, '')

function base(repo: Repo, name: string): string | null {
  if (name === 'HEAD' || name === '@') return headId(repo)
  if (name === 'ORIG_HEAD') return repo.before ?? null
  if (name === 'MERGE_HEAD') return repo.pending?.kind === 'merge' ? repo.pending.theirs : null
  const step = /^(?:HEAD|@)?@\{(\d+)\}$/.exec(name)
  if (step) return repo.reflog[Number(step[1])]?.commit ?? null
  const pair = /^(.*)@\{(?:u|upstream)\}$/.exec(name)
  if (pair) return repo.tracking[repo.upstream[pair[1] || (branchOf(repo) ?? '')] ?? ''] ?? null
  const ref = plainRef(name)
  const known = repo.tags[ref] ?? repo.branches[ref] ?? repo.tracking[ref] ?? (repo.remoteHead?.startsWith(`${ref}/`) ? repo.tracking[repo.remoteHead] : undefined)
  if (known) return known
  if (!/^[0-9a-f]{4,40}$/.test(name)) return null
  const fits = Object.keys(repo.commits).filter((id) => id.startsWith(name))
  return fits.length === 1 ? fits[0]! : null
}

/** Имя коммита, как его пишут в командах: main, v1.0.0, 1a2b3c4, HEAD~2, HEAD^, HEAD@{1}, @{u}. Не нашлось - null. */
export function resolve(repo: Repo, name: string): string | null {
  const [, start = '', steps = ''] = /^(.*?)((?:[~^]\d*)*)$/.exec(name) ?? []
  let id = base(repo, start)
  for (const [, sign, count] of steps.matchAll(/([~^])(\d*)/g)) {
    const number = count === '' ? 1 : Number(count)
    if (sign === '^') {
      if (number > 0) id = repo.commits[id ?? '']?.parents[number - 1] ?? null
    } else for (let step = 0; step < number; step++) id = repo.commits[id ?? '']?.parents[0] ?? null
  }
  return id
}
