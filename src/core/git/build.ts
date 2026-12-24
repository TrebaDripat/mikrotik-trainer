import { folder as dir, laptop, START, text, withFiles } from '@/core/shell/machine'
import type { Machine } from '@/core/shell/types'
import { putFiles, putRepo } from './disk'
import { branchOf, filesAt, headFiles, headId, mergeBase, stampOf } from './history'
import { mergeTrees } from './merge'
import { seal } from './objects'
import type { Files, Repo } from './types'

/** Истории для заданий: описание списком превращается в хранилище, ноутбук и общий сервер. */

/** Один коммит прошлого. Идёт на ветку branch, а если её ещё нет, она отходит от текущего места. */
export interface Past {
  branch?: string
  message: string
  /** Что поменял: новый текст файла или null, если удалил. */
  files?: Record<string, string | null>
  /** Имя автора; по умолчанию это ты. */
  author?: string
  hoursAgo?: number
  /** Влить эту ветку; files тогда - как разняли спор. */
  merge?: string
  tag?: string
}

const HOUR = 3_600_000
const MINUTE = 60_000

/** Ты в учебных историях. Так же подписан ~/.gitconfig ноутбука. */
export const ME = 'Dev <dev@shop.example>'
export const FORGE_URL = 'git@git.shop.example:shop/shop.git'
const MAILS: Record<string, string> = { Илья: 'ilya', Марина: 'marina' }
/** «Илья» - «Илья <ilya@shop.example>». Готовая подпись с почтой остаётся как есть. */
export const signed = (name: string) => (name.includes('<') ? name : `${name} <${MAILS[name] ?? (name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'team')}@shop.example>`)

export const emptyRepo = (branch = 'main'): Repo => ({ commits: {}, branches: {}, tags: {}, head: { branch }, index: {}, tracking: {}, upstream: {}, pending: null, stash: [], reflog: [], bisect: null })

export function applied(files: Files, changes: Record<string, string | null> = {}): Files {
  const next = { ...files }
  for (const [path, body] of Object.entries(changes)) {
    if (body === null) delete next[path]
    else next[path] = body
  }
  return next
}

/** Дописать историю. Коммиты без hoursAgo встают через step один за другим, последний - step назад. */
function grow(start: Repo, past: Past[], { author, now, step }: { author: string; now: number; step: number }): Repo {
  let repo = start
  let last = 0
  const note = (commit: string, line: string) => (repo = { ...repo, reflog: [{ commit, text: line }, ...repo.reflog] })
  for (const [index, item] of past.entries()) {
    const from = branchOf(repo) ?? 'HEAD'
    if (item.branch && item.branch !== from) {
      const at = headId(repo)
      if (!(item.branch in repo.branches) && at) repo = { ...repo, branches: { ...repo.branches, [item.branch]: at } }
      repo = { ...repo, head: { branch: item.branch } }
      const to = headId(repo)
      if (to) note(to, `checkout: moving from ${from} to ${item.branch}`)
    }
    const parent = headId(repo)
    const other = item.merge ? repo.branches[item.merge] : undefined
    if (item.merge && (!other || !parent)) throw new Error(`история задания: ветки ${item.merge} ещё нет, вливать нечего`)
    const merged = other ? mergeTrees(filesAt(repo, mergeBase(repo.commits, parent!, other)), headFiles(repo), repo.commits[other]!.files, { ours: 'HEAD', theirs: item.merge! }) : null
    const files = applied(merged?.files ?? headFiles(repo), item.files)
    const open = Object.keys(merged?.clashes ?? {}).filter((path) => item.files?.[path] === undefined)
    if (open.length > 0) throw new Error(`история задания: слияние ${item.merge} спорит за ${open.join(', ')}, напиши итог в files`)
    // Время не идёт назад: иначе git log перепутает порядок.
    const planned = item.hoursAgo === undefined ? Math.max(now - (past.length - index) * step, last + MINUTE) : now - item.hoursAgo * HOUR
    const at = Math.max(planned, parent ? stampOf(repo.commits[parent]!) + MINUTE : 0)
    last = at
    const commit = seal({ parents: [parent, other].filter((id) => id !== null && id !== undefined), files, message: item.message, author: item.author ? signed(item.author) : author, at })
    const branch = branchOf(repo)!
    repo = { ...repo, commits: { ...repo.commits, [commit.id]: commit }, branches: { ...repo.branches, [branch]: commit.id }, index: files, tags: item.tag ? { ...repo.tags, [item.tag]: commit.id } : repo.tags }
    note(commit.id, item.merge ? `merge ${item.merge}: Merge made by the 'ort' strategy.` : `commit${parent ? '' : ' (initial)'}: ${item.message.split('\n')[0]}`)
  }
  return { ...repo, index: headFiles(repo) }
}

/** Хранилище по списку коммитов. HEAD остаётся на ветке последнего из них. */
export const repoFrom = (past: Past[]): Repo => grow(emptyRepo(), past, { author: ME, now: START, step: 2 * HOUR })

const GITCONFIG = `[user]
	name = Dev
	email = dev@shop.example
[init]
	defaultBranch = main
`

/**
 * Ноутбук dev@laptop с проектом. forge - есть общий сервер, и все ветки на нём уже лежат.
 * work - незакоммиченные правки поверх. folder - имя папки в /home/dev или полный путь.
 */
export function gitLaptop({ past, forge = false, work, folder = 'shop' }: { past: Past[]; forge?: boolean; work?: Record<string, string | null>; folder?: string }): Machine {
  const bare = laptop()
  const root = folder.startsWith('/') ? folder : `/home/dev/${folder}`
  const local = repoFrom(past)
  const pairs = Object.keys(local.branches).map((name) => [name, `origin/${name}`] as const)
  const repo: Repo = forge ? { ...local, remotes: { origin: FORGE_URL }, tracking: Object.fromEntries(pairs.map(([name, pair]) => [pair, local.branches[name]!])), upstream: Object.fromEntries(pairs) } : local
  const m = withFiles({ ...bare, cwd: root, packages: { ...bare.packages, git: '1:2.43.0-1ubuntu7.3' } }, { '/home/dev/.gitconfig': text(GITCONFIG, { owner: 'dev', days: 90 }), [root]: dir({ owner: 'dev', days: 30 }) })
  const ready = putRepo(putFiles(m, root, applied(headFiles(repo), work), 'dev'), root, repo, 'dev')
  return forge ? { ...ready, forge: { url: FORGE_URL, commits: local.commits, branches: local.branches, tags: local.tags, locked: [] } } : ready
}

/** Илья отдал на общий сервер свои коммиты. Твоя копия узнает о них только после git fetch. */
export function colleaguePushes(m: Machine, past: Past[]): Machine {
  if (!m.forge) throw new Error('на этом ноутбуке нет общего сервера: нужен gitLaptop({ forge: true })')
  const { commits, branches, tags } = m.forge
  const start: Repo = { ...emptyRepo('main' in branches ? 'main' : Object.keys(branches)[0]), commits, branches, tags }
  const after = grow(start, past, { author: signed('Илья'), now: m.now, step: 10 * MINUTE })
  return { ...m, forge: { ...m.forge, commits: after.commits, branches: after.branches, tags: after.tags } }
}
