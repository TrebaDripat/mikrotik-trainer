import type { Opts } from '@/core/shell/args'
import { clock, isoDay, parts } from '@/core/shell/format'
import type { Ctx, Machine, Result } from '@/core/shell/types'
import type { EditFile, Manual } from '@/shared/bench/types'
import { identity, WHO_ARE_YOU } from './config'
import { headFiles } from './history'
import { ignorer } from './ignore'
import { inProject, relative } from './paths'
import { conflictsOf } from './status'
import type { Files, Forge, Repo } from './types'

/** Общее для подкоманд. Подкоманда получает хранилище и файлы и отдаёт новые, а на диск их пишет run.ts. */
export interface Git {
  ctx: Ctx
  /** Папка проекта: /home/dev/shop. */
  root: string
  repo: Repo
  /** Файлы проекта, какими они лежат на диске. */
  files: Files
  /** Ключи и слова до «--». */
  opts: Opts
  /** Пути после «--»; null - самого знака не было. */
  paths: string[] | null
  launch?: Launch
}
/** Запустить другую программу: это умеет оболочка, а не git. */
export type Launch = (ctx: Ctx, words: string[]) => Result
export interface Step {
  /** Компьютер, если по дороге запускали другие программы: иначе берём тот, что был. */
  m?: Machine
  repo?: Repo
  /** Файлы проекта целиком: на диск уйдёт только разница. */
  files?: Files
  forge?: Forge
  out?: string
  err?: string
  code?: number
  edit?: EditFile
}
/** Команде вроде init и clone хранилище не обязательно. */
export interface Place {
  ctx: Ctx
  root: string | null
  repo: Repo | null
  opts: Opts
}
export interface Sub {
  manual: Manual
  run?: (git: Git) => Step
  anywhere?: (place: Place) => Result
  sub?: Record<string, Sub>
  /** Слова после команды не наши, а чужой программы: ключи в них не разбираем. */
  raw?: true
}

export const fatal = (text: string): Step => ({ err: `fatal: ${text}\n`, code: 128 })
/** Настоящий git так умеет, а учебный нет: говорим об этом прямо. */
export const notHere = (what: string): Step => ({ err: `тренажёр: ${what}\n`, code: 1 })
export const failed = (text: string, code = 1): Step => ({ err: `error: ${text}\n`, code })
export const hint = (text: string) => text.split('\n').map((line) => `hint:${line ? ` ${line}` : ''}\n`).join('')
export const ambiguous = (name: string): Step => fatal(`ambiguous argument '${name}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'`)
export const unmerged = (what: string): Step => ({
  err: `error: ${what} is not possible because you have unmerged files.\n${hint("Fix them up in the work tree, and then use 'git add/rm <file>'\nas appropriate to mark resolution and make a commit.")}fatal: Exiting because of an unresolved conflict.\n`,
  code: 128,
})

/** Tue Mar 16 10:15:02 2027 +0000 */
export const gitDate = (at: number) => `${parts(at).weekday} ${parts(at).month} ${parts(at).day} ${clock(at)} ${parts(at).year} +0000`
/** 2027-03-16 10:15:02 +0000 */
export const isoDate = (at: number) => `${isoDay(at)} ${clock(at)} +0000`
/** В git время коммита хранится в целых секундах. */
export const nowOf = ({ m }: Ctx) => Math.floor(m.now / 1000) * 1000

export const isStep = (value: object): value is Step => 'code' in value && 'err' in value

/** Кем подписать коммит. Не настроено - готовый отказ. */
export function signer({ ctx, repo }: Pick<Git, 'ctx' | 'repo'>): { who: string; auto: boolean } | Step {
  const found = identity(ctx.m, ctx.user, repo)
  return 'missing' in found ? { err: WHO_ARE_YOU(found.missing), code: 128 } : found
}

/** Как назвать файл человеку: от папки, в которой он стоит. */
export function shownIn({ ctx, root }: Git): (path: string) => string {
  const here = inProject(ctx.m, root, ctx.m.cwd) ?? ''
  return (path) => relative(here, path)
}

/** Слова в пути от папки проекта. Файл снаружи - отказ. */
export function specsOf({ ctx, root }: Git, words: string[]): string[] | Step {
  const specs = words.map((word) => inProject(ctx.m, root, word))
  const outside = words[specs.indexOf(null)]
  return outside === undefined ? specs.filter((spec) => spec !== null) : fatal(`${outside}: '${outside}' is outside repository at '${root}'`)
}

/** Записать, где теперь HEAD: по этому журналу потом находят потерянное. */
export const noted = (repo: Repo, commit: string, text: string): Repo => ({ ...repo, reflog: [{ commit, text }, ...repo.reflog].slice(0, 200) })
/** Сдвинуть то, на чём стоим: ветку, а без ветки сам HEAD. */
export const advance = (repo: Repo, commit: string, text: string): Repo => noted('branch' in repo.head ? { ...repo, branches: { ...repo.branches, [repo.head.branch]: commit } } : { ...repo, head: { commit } }, commit, text)

/** Файлы разобраны: спор о них закрыт. Без paths закрыты все. */
export function settled(repo: Repo, paths?: Iterable<string>): Repo {
  const done = new Set(paths ?? conflictsOf(repo))
  const { clashes = {}, ...rest } = repo
  const left = Object.fromEntries(Object.entries(clashes).filter(([path]) => !done.has(path)))
  const pending = repo.pending && { ...repo.pending, conflicts: repo.pending.conflicts.filter((path) => !done.has(path)) }
  return { ...rest, pending, ...(Object.keys(left).length > 0 && { clashes: left }) }
}

// ---------- папка и индекс ----------

export interface Taken {
  index: Files
  files: Files
  /** Незакоммиченные правки, которые пришлось бы затереть. */
  dirty: string[]
  /** Файлы, о которых git не знает, а на их место просится другой. */
  untracked: string[]
}

/** Перейти от снимка head к другому. Свои правки едут с собой, если новый снимок их файлов не трогает. */
export function takeTree(head: Files, index: Files, files: Files, target: Files): Taken {
  const hidden = ignorer(files)
  const taken: Taken = { index: { ...index }, files: { ...files }, dirty: [], untracked: [] }
  for (const path of [...new Set([...Object.keys(head), ...Object.keys(target)])].sort()) {
    const [was, next, staged, now] = [head[path], target[path], index[path], files[path]]
    if (was === next || staged === next) continue
    if (was === undefined && staged === undefined && now !== undefined && !hidden(path)) taken.untracked.push(path)
    else if (staged !== was || (was !== undefined && now !== undefined && now !== was)) taken.dirty.push(path)
    else for (const place of [taken.index, taken.files]) {
      if (next === undefined) delete place[path]
      else place[path] = next
    }
  }
  return taken
}

/** Отказ: чьи правки мешают. null - ничего не мешает. */
export function blocked({ dirty, untracked }: Taken, by: 'checkout' | 'merge'): string | null {
  const list = (paths: string[]) => paths.map((path) => `\t${path}\n`).join('')
  const before = by === 'checkout' ? 'before you switch branches' : 'before you merge'
  if (dirty.length + untracked.length === 0) return null
  return `${dirty.length > 0 ? `error: Your local changes to the following files would be overwritten by ${by}:\n${list(dirty)}Please commit your changes or stash them ${before}.\n` : ''}${untracked.length > 0 ? `error: The following untracked working tree files would be overwritten by ${by}:\n${list(untracked)}Please move or remove them ${before}.\n` : ''}Aborting\n`
}

/** Всё, о чём git знает, становится как в снимке; о чём не знает - остаётся. Так делает reset --hard. */
export function hardFiles(repo: Repo, files: Files, target: Files): Files {
  const known = new Set([...Object.keys(repo.index), ...Object.keys(headFiles(repo)), ...conflictsOf(repo)])
  return { ...Object.fromEntries(Object.entries(files).filter(([path]) => !known.has(path))), ...target }
}
