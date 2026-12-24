import { isResult, parseArgs } from '@/core/shell/args'
import { allowed } from '@/core/shell/fs'
import { withoutFiles } from '@/core/shell/machine'
import type { Ctx, Machine, Result } from '@/core/shell/types'
import type { Manual } from '@/shared/bench/types'
import { fatal, type Launch, type Step, type Sub } from './command'
import { bisect } from './commands/bisect'
import { branch, tag } from './commands/branch'
import { commit, finishMessage } from './commands/commit'
import { config } from './commands/config'
import { log, reflog, show } from './commands/log'
import { blame, catFile, diff } from './commands/look'
import { merge } from './commands/merge'
import { cherryPick, revert } from './commands/pick'
import { pull } from './commands/pull'
import { push, pushable } from './commands/push'
import { rebase } from './commands/rebase'
import { add, init, mv, rm, status } from './commands/save'
import { clone, fetch, remote } from './commands/server'
import { stash } from './commands/stash'
import { checkout, switchTo } from './commands/switch'
import { reset, restore } from './commands/undo'
import { globalPairs, setting } from './config'
import { EDITED, folderFiles, putFiles, putRepo, rootOf, settleRepos } from './disk'
import { branchOf, refsOf } from './history'
import { inProject, relative } from './paths'
import { conflictsOf, statusOf } from './status'

/** Команда git целиком: находит подкоманду, даёт ей хранилище и файлы с диска, а итог пишет обратно на диск. */
const SUBS: Record<string, Sub> = { init, clone, config, status, add, commit, diff, log, show, branch, switch: switchTo, checkout, merge, rebase, restore, reset, revert, stash, 'cherry-pick': cherryPick, tag, blame, reflog, bisect, rm, mv, remote, fetch, pull, push, 'cat-file': catFile }

const manualOf = ({ manual, sub }: Sub): Manual => ({ ...manual, ...(sub && { sub: Object.fromEntries(Object.entries(sub).map(([name, inner]) => [name, manualOf(inner)])) }) })

export const GIT_MANUAL: Manual = { about: 'помнит все версии проекта: кто, когда и зачем их менял', flags: { '--version': 'какая это версия git' }, sub: Object.fromEntries(Object.entries(SUBS).map(([name, sub]) => [name, manualOf(sub)])), args: ['что сделать'] }

/** Что настоящий git умеет, а учебный нет: об этом говорим прямо, а не словами «нет такой команды». */
const REAL = ['am', 'apply', 'archive', 'bundle', 'check-ignore', 'clean', 'describe', 'difftool', 'filter-branch', 'format-patch', 'fsck', 'gc', 'grep', 'gui', 'hash-object', 'instaweb', 'ls-files', 'ls-remote', 'ls-tree', 'maintenance', 'mergetool', 'notes', 'prune', 'range-diff', 'request-pull', 'rerere', 'rev-list', 'rev-parse', 'shortlog', 'sparse-checkout', 'submodule', 'symbolic-ref', 'update-index', 'update-ref', 'verify-commit', 'whatchanged', 'worktree', 'write-tree']

/** Сколько букв надо поправить, чтобы вышло другое слово. */
function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (__, j) => i || j))
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? rows[i - 2]![j - 2]! + 1 : Infinity
      rows[i]![j] = i && j ? Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1), swapped) : i || j
    }
  }
  return rows[a.length]![b.length]!
}

function unknown(name: string): Result {
  if (REAL.includes(name)) return { err: `тренажёр: git ${name} здесь не работает. Что работает, покажет man git\n`, code: 1 }
  const near = Object.keys(SUBS).filter((word) => distance(word, name) <= 2 || (name.length > 2 && word.startsWith(name)))
  const best = Math.min(...near.map((word) => distance(word, name)))
  const shown = near.filter((word) => distance(word, name) === best)
  return { err: `git: '${name}' is not a git command. See 'git --help'.\n${shown.length > 0 ? `\nThe most similar command${shown.length === 1 ? ' is' : 's are'}\n${shown.map((word) => `\t${word}\n`).join('')}` : ''}`, code: 1 }
}

/** Записать на диск то, что подкоманда поменяла. */
function write(ctx: Ctx, root: string, { m: later, repo, files, forge, edit, ...said }: Step): Result {
  let m = later ?? ctx.m
  if ((repo || files || forge) && !allowed(m, ctx.user, m.disk[`${root}/.git`]!, 'w')) return { err: `fatal: Unable to create '${root}/.git/index.lock': Permission denied\n`, code: 128 }
  if (files) m = putFiles(m, root, files, ctx.user)
  if (repo) m = putRepo(m, root, repo, ctx.user)
  if (forge) m = { ...m, forge }
  // Старый файл с подписью убираем: появится снова - значит, в редакторе его сохранили.
  if (edit) m = withoutFiles(m, edit.path)
  return { ...said, m, ...(edit && { edit }) }
}

const messagePaths = (root: string) => EDITED.map((name) => `${root}/.git/${name}`)

/**
 * Подпись коммита сохранили в редакторе: git ждал её и теперь доделывает дело.
 * Вызывают сразу после записи файла. null - этот файл git не ждёт.
 */
export function finishEdit(m: Machine, path: string, user = m.user): Result | null {
  const root = Object.keys(m.repos).find((at) => messagePaths(at).includes(path))
  const node = m.disk[path]
  if (!root || !m.repos[root]!.editing || node?.kind !== 'file') return null
  const ctx: Ctx = { m, name: 'git', args: [], user, env: {}, stdin: null, tty: true }
  return write(ctx, root, finishMessage({ ctx, root, repo: m.repos[root]!, files: folderFiles(m, root), opts: { has: () => false, get: () => undefined, all: () => [], rest: [] }, paths: null }, node.text))
}

/** Редактор закрыли, а о сохранении никто не сказал: доделываем при следующей команде git. */
function catchUp(m: Machine, root: string, user: string): { m: Machine; lead: string } {
  const repo = m.repos[root]!
  if (!repo.editing) return { m, lead: '' }
  const saved = messagePaths(root).find((path) => m.disk[path])
  const done = saved ? finishEdit(m, saved, user) : null
  if (done?.m) return { m: done.m, lead: (done.err ?? '') + (done.out ?? '') }
  const { editing: _, ...rest } = repo
  return { m: { ...m, repos: { ...m.repos, [root]: rest } }, lead: '' }
}

export function runGit(ctx: Ctx, launch?: Launch): Result {
  const root = rootOf(ctx.m)
  const settledRepos = settleRepos(ctx.m, root)
  const { m, lead } = root && settledRepos.repos[root] ? catchUp(settledRepos, root, ctx.user) : { m: settledRepos, lead: '' }
  const at = { ...ctx, m }
  const repo = root ? (m.repos[root] ?? null) : null
  const result = dispatch(at, repo ? root : null, launch)
  // Поток ошибок на экране идёт первым: ответ о прошлом деле должен стоять до нового.
  return { ...result, ...(result.m || m !== ctx.m ? { m: result.m ?? m } : {}), ...(lead && { err: lead + (result.err ?? '') }) }
}

function dispatch(ctx: Ctx, root: string | null, launch?: Launch): Result {
  const { m, user } = ctx
  const repo = root ? m.repos[root]! : null
  const [typed, ...rest] = ctx.args
  if (typed === '--version' || typed === '-v' || typed === 'version') return { out: 'git version 2.43.0\n' }
  if (!typed || typed === 'help' || typed === '--help' || typed === '-h') return { err: 'тренажёр: после git пишут, что сделать: git status, git add, git commit. Всё, что здесь работает, покажет man git\n', code: 1 }
  if (typed.startsWith('-')) return { err: `тренажёр: git здесь не знает ключ ${typed} перед подкомандой\n`, code: 1 }
  const alias = SUBS[typed] ? undefined : setting(m, user, repo, `alias.${typed.toLowerCase()}`)
  const [name = '', ...words] = [...(alias?.split(/\s+/) ?? [typed]), ...rest]
  let sub = SUBS[name]
  if (!sub) return unknown(name)
  let title = `git ${name}`
  for (let inner = sub.sub?.[words[0] ?? '']; inner; inner = sub.sub?.[words[0] ?? '']) {
    title += ` ${words.shift()}`
    sub = inner
  }
  if (words.includes('--help') || words.includes('-h')) return { err: `тренажёр: справка здесь короткая: man ${title.split(' ').slice(0, 2).join(' ')}\n`, code: 1 }

  const cut = words.indexOf('--')
  // git log -5 - то же, что git log -n 5.
  const counts = sub.manual.flags?.['-n'] !== undefined
  const own = (cut < 0 ? words : words.slice(0, cut)).flatMap((word) => (counts && /^-\d+$/.test(word) ? ['-n', word.slice(1)] : [word]))
  const opts = sub.raw ? { has: () => false, get: () => undefined, all: () => [], rest: words } : parseArgs({ name: title, args: own }, sub.manual)
  if (isResult(opts)) return opts
  if (sub.anywhere) return sub.anywhere({ ctx, root, repo, opts })
  if (!root || !repo) return fatal('not a git repository (or any of the parent directories): .git')
  const owner = m.disk[`${root}/.git`]!.owner
  const trusted = globalPairs(m, user).some(([key, value]) => key === 'safe.directory' && (value === root || value === '*'))
  if (user !== 'root' && owner !== user && !trusted) return fatal(`detected dubious ownership in repository at '${root}'\nTo add an exception for this directory, call:\n\n\tgit config --global --add safe.directory ${root}`)
  return write(ctx, root, sub.run!({ ctx, root, repo, files: folderFiles(m, root), opts, paths: cut < 0 ? null : words.slice(cut + 1), launch }))
}

/** Чем продолжить по Tab: ветки там, где ждут ветку, и файлы там, где ждут файл. */
export function completeGit(m: Machine, words: string[]): string[] {
  const [name = '', ...rest] = words
  const sub = SUBS[name]
  if (!sub) return []
  if (sub.sub && rest.length === 0) return Object.keys(sub.sub)
  const root = rootOf(m)
  const repo = root ? m.repos[root] : undefined
  if (!root || !repo) return []
  const files = folderFiles(m, root)
  const here = inProject(m, root, m.cwd) ?? ''
  const shown = (paths: string[]) => paths.map((path) => relative(here, path))
  const { staged, unstaged, untracked } = statusOf(repo, files)
  const changed = [...unstaged.map(({ path }) => path), ...conflictsOf(repo)]
  const refs = refsOf(repo)
  const names = refs.map(({ text }) => text)
  const branches = Object.keys(repo.branches)
  if (rest.includes('--')) return shown(name === 'reset' ? staged.map(({ path }) => path) : changed)
  switch (name) {
    case 'add':
      return shown([...changed, ...untracked])
    case 'restore':
      return shown(rest.includes('--staged') || rest.includes('-S') ? staged.map(({ path }) => path) : changed)
    case 'rm':
    case 'mv':
    case 'blame':
      return shown(Object.keys(repo.index))
    case 'switch':
      return [...new Set([...branches.filter((branchName) => branchName !== branchOf(repo)), ...Object.keys(repo.tracking).map((ref) => ref.slice(ref.indexOf('/') + 1))])]
    case 'checkout':
    case 'diff':
      return [...names, ...shown(changed)]
    case 'branch':
      return branches
    case 'merge':
    case 'rebase':
    case 'reset':
    case 'revert':
    case 'cherry-pick':
    case 'log':
    case 'show':
    case 'tag':
    case 'bisect':
      return names
    case 'push':
    case 'pull':
    case 'fetch': {
      const remotes = Object.keys(repo.remotes ?? {})
      return rest.some((word) => remotes.includes(word)) ? (name === 'push' ? pushable(repo) : Object.keys(repo.tracking).map((ref) => ref.slice(ref.indexOf('/') + 1))) : remotes
    }
    default:
      return []
  }
}
