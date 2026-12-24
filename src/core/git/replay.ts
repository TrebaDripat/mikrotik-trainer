import { ancestors, filesAt, headFiles, subjectOf, topo, walk, type Commits } from './history'
import { mergeTrees, type TreeMerge } from './merge'
import { short } from './objects'
import { patchKey } from './patch'
import type { Commit, Repo } from './types'

/** Повторить чужую правку на новом месте: на этом держатся rebase, cherry-pick и revert. */

/** Как git подписывает сторону спора: 208d0df (Цена 1). */
const labelOf = (commit: Commit) => `${short(commit.id)} (${subjectOf(commit.message)})`

/** back - наоборот, отменить её. mainline - какого родителя считать прошлым у слияния. */
export function replay(repo: Repo, id: string, back = false, mainline = 1): TreeMerge {
  const commit = repo.commits[id]!
  const before = filesAt(repo, commit.parents[mainline - 1])
  return back
    ? mergeTrees(commit.files, headFiles(repo), before, { ours: 'HEAD', theirs: `parent of ${labelOf(commit)}` })
    : mergeTrees(before, headFiles(repo), commit.files, { ours: 'HEAD', theirs: labelOf(commit) })
}

const keyOf = (commits: Commits, { files, parents }: Commit) => patchKey(commits[parents[0] ?? '']?.files ?? {}, files)

/** Что перенесёт rebase, от старых к новым: слияния выпадают, а уже перенесённые правки пропускаются. */
export function rebaseList(commits: Commits, original: string, onto: string): { todo: string[]; skipped: string[] } {
  const mine = topo(walk(commits, [original], ancestors(commits, [onto])), ({ parents }) => parents).filter(({ parents }) => parents.length < 2).reverse()
  const there = new Set(walk(commits, [onto], ancestors(commits, [original])).filter(({ parents }) => parents.length < 2).map((commit) => keyOf(commits, commit)))
  const known = (commit: Commit) => there.has(keyOf(commits, commit)) && keyOf(commits, commit) !== ''
  return { todo: mine.filter((commit) => !known(commit)).map(({ id }) => id), skipped: mine.filter(known).map(({ id }) => id) }
}

/** Что незаконченный rebase уже брал в работу, вместе с тем, на чём остановился. */
export function rebaseDone(repo: Repo): string[] {
  if (repo.pending?.kind !== 'rebase') return []
  const { original, onto, left } = repo.pending
  const { todo } = rebaseList(repo.commits, original, onto)
  return todo.slice(0, todo.length - left.length)
}
