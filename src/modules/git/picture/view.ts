import { folderFiles, graphOf, headId, statusOf } from '@/core/git'
import { ancestors } from '@/core/git/history'
import type { Commit, Files, Forge, GraphNode, Repo } from '@/core/git/types'
import type { Machine } from '@/core/shell'
import { SHOP_DIR } from '../story'

/** Что показывает картинка: история, общий сервер и три полки. Только данные, без пикселей. */

/** Цвет дорожки. Фиолетовым рисуется только то, что пришло с сервера, бледным - потерянное. */
export type Paint = 'office' | 'guest' | 'lan' | 'wan' | 'pale'

export interface Flag {
  text: string
  /** head - лента «ты здесь», branch - своя ветка, remote - что известно о ветке сервера. */
  kind: 'head' | 'branch' | 'remote' | 'tag'
  current: boolean
  paint: Paint
}
export interface Dot {
  commit: Commit
  short: string
  column: number
  lane: number
  paint: Paint
  lost: boolean
  /** Здесь стоит HEAD. */
  here: boolean
  /** Поиск виноватого через bisect: проверен, сломан или уже не под подозрением. */
  mark: 'good' | 'bad' | 'out' | null
  flags: Flag[]
}
export interface ServerDot {
  commit: Commit
  column: number
  /** Такой коммит уже есть и у тебя. */
  known: boolean
  /** Ветки сервера, которые стоят на этом коммите. */
  flags: string[]
}
export interface ServerView {
  url: string
  dots: ServerDot[]
  /** Сколько на сервере коммитов, которых у тебя нет, и сколько твоих ещё не отдано. */
  fresh: number
  unsent: number
}

export type FileKind = 'new' | 'modified' | 'deleted'
export interface ShelfFile {
  path: string
  kind: FileKind
}
/** Одно спорное место файла: что в твоей ветке и что в чужой. */
export interface Dispute {
  path: string
  ours: string[]
  theirs: string[]
  /** Как названа чужая сторона: имя ветки или подпись коммита. */
  from: string
}
export interface ShelvesView {
  folder: ShelfFile[]
  index: ShelfFile[]
  /** Файлы последнего коммита. */
  saved: string[]
  conflicted: string[]
  disputes: Dispute[]
  ignored: string[]
}

export interface Picture {
  /** Папка проекта: /home/dev/shop. */
  folder: string
  /** Что лежит в папке сейчас. */
  files: Files
  repo: Repo | null
  /** Ветка, на которой стоят; null - HEAD смотрит прямо на коммит. */
  branch: string | null
  dots: Dot[]
  columns: number
  lanes: number
  server: ServerView | null
  shelves: ShelvesView
  /** Что сейчас не закончено: короткая подпись под «Твоя копия». */
  busy: string | null
}

/** Папка, за которой следит картинка: первое хранилище на ноутбуке, а до git init - папка магазина. */
export const folderOf = (m: Machine) => Object.keys(m.repos)[0] ?? SHOP_DIR

const LANES: Paint[] = ['office', 'guest', 'lan']

/** main всегда синяя, остальные ветки по очереди: цвет метки не меняется, когда она переезжает на свою дорожку. */
function branchPaints(repo: Repo): Record<string, Paint> {
  const others = Object.keys(repo.branches).filter((name) => name !== 'main')
  return Object.fromEntries([['main', 'office' as Paint], ...others.map((name, index) => [name, LANES[1 + (index % 2)]!] as const)])
}

function marksOf(repo: Repo): Record<string, Dot['mark']> {
  if (!repo.bisect) return {}
  const { good, bad } = repo.bisect
  const cleared = ancestors(repo.commits, good)
  const suspects = bad ? ancestors(repo.commits, [bad]) : null
  return Object.fromEntries(Object.keys(repo.commits).map((id) => [id, id === bad ? 'bad' : good.includes(id) ? 'good' : cleared.has(id) || (suspects && !suspects.has(id)) ? 'out' : null]))
}

/** Сколько коммитов ещё под подозрением, не считая заведомо сломанного. */
export function suspectsLeft(repo: Repo): number | null {
  if (!repo.bisect?.bad || repo.bisect.good.length === 0) return null
  const cleared = ancestors(repo.commits, repo.bisect.good)
  return [...ancestors(repo.commits, [repo.bisect.bad])].filter((id) => !cleared.has(id)).length - 1
}

function dotsOf(repo: Repo, nodes: GraphNode[]): Dot[] {
  const paints = branchPaints(repo)
  const here = headId(repo)
  const own = ancestors(repo.commits, [...Object.values(repo.branches), ...(here ? [here] : [])])
  const marks = marksOf(repo)
  // Забрали через pull: дорожка остаётся фиолетовой и после слияния. Откуда она, говорит подпись, которую пишет git.
  const fromServer = new Set(nodes.flatMap(({ id, parents }) => (/^Merge (branch '.+' of |remote-tracking branch )/.test(repo.commits[id]!.message) ? parents.slice(1) : [])))
  // Дорожка одного цвета с веткой, которая стоит на её конце.
  const lanePaint: Record<number, Paint> = { 0: 'office' }
  for (const node of [...nodes].sort((a, b) => a.column - b.column)) {
    if (node.lane === 0) continue
    const branch = node.labels.find((label) => label.kind === 'branch')
    if (branch) lanePaint[node.lane] = paints[branch.text] ?? 'guest'
    else if (fromServer.has(node.id)) lanePaint[node.lane] = 'wan'
  }
  return nodes.map((node) => ({
    commit: repo.commits[node.id]!,
    short: node.short,
    column: node.column,
    lane: node.lane,
    paint: node.lost ? 'pale' : own.has(node.id) ? (lanePaint[node.lane] ?? LANES[node.lane % LANES.length]!) : 'wan',
    lost: node.lost,
    here: node.id === here,
    mark: marks[node.id] ?? null,
    flags: flagsOf(repo, node, paints, node.id === here),
  }))
}

/** Порядок меток над кружком: лента, своя ветка, остальные ветки, теги, ветки сервера. */
function flagsOf(repo: Repo, node: GraphNode, paints: Record<string, Paint>, here: boolean): Flag[] {
  const current = 'branch' in repo.head ? repo.head.branch : null
  const of = (kind: Flag['kind']) => node.labels.filter((label) => label.kind === kind).map((label) => label.text)
  const branches = of('branch').sort((a, b) => Number(b === current) - Number(a === current))
  return [
    ...(here ? [{ text: 'HEAD', kind: 'head' as const, current: true, paint: 'pale' as Paint }] : []),
    ...branches.map((text) => ({ text, kind: 'branch' as const, current: text === current, paint: paints[text] ?? 'guest' })),
    ...of('tag').map((text) => ({ text, kind: 'tag' as const, current: false, paint: 'pale' as Paint })),
    ...of('remote').map((text) => ({ text, kind: 'remote' as const, current: false, paint: 'wan' as Paint })),
  ]
}

/** Сервер стоит на тех же столбцах, что и своя история: одинаковые коммиты оказываются друг над другом. */
function serverOf(repo: Repo, forge: Forge, dots: Dot[]): ServerView {
  const columns = new Map(dots.map((dot) => [dot.commit.id, dot.column]))
  const reach = ancestors(forge.commits, Object.values(forge.branches))
  const taken = new Set<number>()
  const list = [...reach].map((id) => forge.commits[id]!).sort((a, b) => a.at - b.at)
  const placed = list.map((commit): ServerDot => {
    let column = columns.get(commit.id) ?? Math.max(-1, ...commit.parents.map((id) => columns.get(id) ?? -1)) + 1
    while (taken.has(column)) column++
    taken.add(column)
    columns.set(commit.id, column)
    return { commit, column, known: Boolean(repo.commits[commit.id]), flags: Object.keys(forge.branches).filter((name) => forge.branches[name] === commit.id) }
  })
  const own = ancestors(repo.commits, Object.values(repo.branches))
  return { url: forge.url, dots: placed, fresh: placed.filter((dot) => !dot.known).length, unsent: [...own].filter((id) => !reach.has(id)).length }
}

/** Стороны спора из самого файла: между <<<<<<< и ======= своё, до >>>>>>> чужое. */
export function disputesIn(path: string, text: string): Dispute[] {
  const found: Dispute[] = []
  let now: Dispute | null = null
  let side: 'ours' | 'theirs' = 'ours'
  for (const line of text.split('\n')) {
    if (line.startsWith('<<<<<<< ')) {
      now = { path, ours: [], theirs: [], from: '' }
      side = 'ours'
    } else if (now && /^={7}$/.test(line)) side = 'theirs'
    else if (now && line.startsWith('>>>>>>> ')) {
      found.push({ ...now, from: line.slice(8) })
      now = null
    } else if (now) now[side].push(line)
  }
  return found
}

/** Одна сторона правила файл, другая его удалила: меток внутри нет, поэтому стороны берём из хранилища. */
function sidesOf(repo: Repo, path: string, text: string): Dispute[] {
  const found = disputesIn(path, text)
  const clash = repo.clashes?.[path]
  if (found.length > 0 || !clash || (clash.ours !== null && clash.theirs !== null)) return found
  const start = (side: string | null) => side?.split('\n').slice(0, 2) ?? []
  return [{ path, ours: start(clash.ours), theirs: start(clash.theirs), from: repo.pending?.kind === 'merge' ? repo.pending.from : 'другой коммит' }]
}

function busyOf(repo: Repo): string | null {
  if (repo.pending?.kind === 'merge') return repo.pending.conflicts.length > 0 ? 'слияние ждёт тебя' : 'слияние ждёт коммита'
  if (repo.pending?.kind === 'rebase') return 'rebase не закончен'
  if (repo.pending) return `${repo.pending.kind} не закончен`
  if (repo.bisect) {
    const left = suspectsLeft(repo)
    return left === null ? 'идёт bisect' : left === 0 ? 'bisect: виноватый найден' : `bisect: под подозрением ${left}`
  }
  if ('commit' in repo.head) return 'ты без ветки'
  return repo.stash.length > 0 ? `в stash отложено: ${repo.stash.length}` : null
}

const NO_SHELVES: ShelvesView = { folder: [], index: [], saved: [], conflicted: [], disputes: [], ignored: [] }

export function pictureOf(m: Machine): Picture {
  const folder = folderOf(m)
  const files = folderFiles(m, folder)
  const repo = m.repos[folder] ?? null
  if (!repo) return { folder, files, repo, branch: null, dots: [], columns: 0, lanes: 0, server: null, busy: null, shelves: { ...NO_SHELVES, folder: Object.keys(files).sort().map((path) => ({ path, kind: 'new' })) } }

  const dots = dotsOf(repo, graphOf(repo))
  const server = m.forge ? serverOf(repo, m.forge, dots) : null
  const { staged, unstaged, untracked, conflicted, ignored } = statusOf(repo, files)
  const here = headId(repo)
  return {
    folder,
    files,
    repo,
    branch: 'branch' in repo.head ? repo.head.branch : null,
    dots,
    columns: Math.max(0, ...dots.map((dot) => dot.column + 1), ...(server?.dots ?? []).map((dot) => dot.column + 1)),
    lanes: Math.max(0, ...dots.map((dot) => dot.lane + 1)),
    server,
    busy: busyOf(repo),
    shelves: {
      folder: [...unstaged, ...untracked.map((path) => ({ path, kind: 'new' as const }))],
      index: staged,
      saved: here ? Object.keys(repo.commits[here]!.files).sort() : [],
      conflicted,
      disputes: conflicted.flatMap((path) => sidesOf(repo, path, files[path] ?? '')),
      ignored,
    },
  }
}
