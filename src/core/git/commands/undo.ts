import { advance, ambiguous, failed, fatal, hardFiles, settled, specsOf, type Git, type Step, type Sub } from '../command'
import { filesAt, headFiles, headId, resolve, subjectOf } from '../history'
import { short } from '../objects'
import { matching } from '../paths'
import { conflictsOf, statusOf } from '../status'
import type { Files, Repo } from '../types'

/** Вернуть как было: restore и reset. */

interface Wish {
  /** Как файлы назвали и пути от папки проекта. */
  words: string[]
  specs: string[]
  /** Из какого снимка брать; null - из индекса. */
  from: Files | null
  folder: boolean
  index: boolean
  /** В споре взять одну сторону. */
  side?: 'ours' | 'theirs'
  /** Файлы, которых в снимке нет, не удалять: так ведёт себя checkout. */
  keep?: boolean
}

export function putBack({ repo, files }: Pick<Git, 'repo' | 'files'>, { words, specs, from, folder, index, side, keep }: Wish): Step & { count?: number } {
  const source = from ?? repo.index
  const open = conflictsOf(repo)
  const chosen = new Set<string>()
  for (const [at, spec] of specs.entries()) {
    const fits = matching(spec, new Set([...Object.keys(source), ...(keep ? [] : Object.keys(repo.index)), ...open]))
    if (fits.length === 0) return failed(`pathspec '${words[at]}' did not match any file(s) known to git`)
    fits.forEach((path) => chosen.add(path))
  }
  const stuck = from === null && folder && !side ? [...chosen].filter((path) => open.includes(path)) : []
  if (stuck.length > 0) return { err: stuck.map((path) => `error: path '${path}' is unmerged\n`).join(''), code: 1 }
  const next = { index: { ...repo.index }, files: { ...files } }
  let count = 0
  for (const path of chosen) {
    const body = side && open.includes(path) ? (repo.clashes?.[path]?.[side] ?? undefined) : source[path]
    if (side && open.includes(path) && body === undefined) return failed(`path '${path}' does not have ${side === 'ours' ? 'our' : 'their'} version`)
    if (folder && files[path] !== body) count++
    for (const place of [...(folder ? [next.files] : []), ...(index ? [next.index] : [])]) {
      if (body === undefined) delete place[path]
      else place[path] = body
    }
  }
  return { repo: { ...(index ? settled(repo, chosen) : repo), index: next.index }, files: next.files, count }
}

export const restore: Sub = {
  manual: {
    about: 'возвращает файл, каким он был: правки в папке пропадут',
    flags: { '--staged': 'убрать из индекса, саму правку оставить', '-S': 'то же, что --staged', '--worktree': 'вернуть в папке; вместе с --staged и там и там', '-W': 'то же, что --worktree', '--source': 'из какого коммита взять', '-s': 'то же, что --source', '--ours': 'в споре взять нашу версию', '--theirs': 'в споре взять чужую версию' },
    takes: ['--source', '-s'],
    args: ['какой файл'],
  },
  run: (git) => {
    const { repo, opts, paths } = git
    const words = [...opts.rest, ...(paths ?? [])]
    if (words.length === 0) return fatal('you must specify path(s) to restore')
    const specs = specsOf(git, words)
    if (!Array.isArray(specs)) return specs
    const staged = opts.has('--staged', '-S')
    const name = opts.get('--source', '-s') ?? (staged ? 'HEAD' : undefined)
    const id = name === undefined ? null : resolve(repo, name)
    if (name !== undefined && !id && (name !== 'HEAD' || headId(repo))) return fatal(`could not resolve ${name}`)
    // Без ключей файл берут из индекса, а с --staged сам индекс возвращают к последнему коммиту.
    const { count: _, ...step } = putBack(git, { words, specs, from: name === undefined ? null : filesAt(repo, id), folder: !staged || opts.has('--worktree', '-W'), index: staged, side: opts.has('--ours') ? 'ours' : opts.has('--theirs') ? 'theirs' : undefined })
    return step
  },
}

/** Правки, которые остались в папке после того, как индекс вернули. */
const leftText = (repo: Repo, files: Files) => {
  const { unstaged } = statusOf(repo, files)
  return unstaged.length === 0 ? '' : `Unstaged changes after reset:\n${unstaged.map(({ path, kind }) => `${kind === 'deleted' ? 'D' : 'M'}\t${path}\n`).join('')}`
}

/** Бросить незаконченное слияние или перенос одного коммита. Сам rebase при этом продолжается. */
export const calmed = (repo: Repo): Repo => {
  const next = settled(repo)
  return next.pending?.kind === 'rebase' ? next : { ...next, pending: null }
}

export const reset: Sub = {
  manual: {
    about: 'переставляет ветку на другой коммит, а с именем файла убирает его из индекса',
    flags: { '--soft': 'двигается только ветка: индекс и папка останутся', '--mixed': 'ветка и индекс; папка останется (так и без ключа)', '--hard': 'всё сразу: незакоммиченные правки пропадут' },
    args: ['на какой коммит: HEAD~1 значит «на один назад»'],
  },
  run: (git) => {
    const { repo, files, opts, paths } = git
    const [first, ...rest] = opts.rest
    const id = first === undefined ? null : resolve(repo, first)
    const known = Object.keys({ ...repo.index, ...headFiles(repo), ...files })
    const isPath = first !== undefined && !id && specsOf(git, [first]) instanceof Array && matching((specsOf(git, [first]) as string[])[0]!, known).length > 0
    if (first !== undefined && !id && (!isPath || paths !== null)) return ambiguous(first)
    const words = [...(isPath ? [first!] : []), ...rest, ...(paths ?? [])]
    const mode = (['--soft', '--mixed', '--hard'] as const).find((flag) => opts.has(flag)) ?? '--mixed'
    const target = id ?? headId(repo)

    if (words.length > 0) {
      if (mode !== '--mixed') return fatal(`Cannot do ${mode.slice(2)} reset with paths.`)
      const specs = specsOf(git, words)
      if (!Array.isArray(specs)) return specs
      const lost = words[specs.findIndex((spec) => matching(spec, known).length === 0)]
      if (lost !== undefined) return ambiguous(lost)
      const { repo: next } = putBack(git, { words, specs, from: filesAt(repo, target), folder: false, index: true })
      return next ? { repo: next, out: leftText(next, files) } : {}
    }
    if (!target) return mode === '--mixed' ? { repo: { ...repo, index: {} } } : fatal("Failed to resolve 'HEAD' as a valid revision.")
    if (mode === '--soft' && (repo.pending?.kind === 'merge' || conflictsOf(repo).length > 0)) return fatal('Cannot do a soft reset in the middle of a merge.')
    const moved = advance({ ...repo, before: headId(repo) ?? undefined }, target, `reset: moving to ${first ?? 'HEAD'}`)
    if (mode === '--soft') return { repo: moved }
    const snapshot = filesAt(repo, target)
    const next = { ...calmed(moved), index: snapshot }
    if (mode === '--mixed') return { repo: next, out: leftText(next, files) }
    return { repo: next, files: hardFiles(repo, files, snapshot), out: `HEAD is now at ${short(target)} ${subjectOf(repo.commits[target]!.message)}\n` }
  },
}
