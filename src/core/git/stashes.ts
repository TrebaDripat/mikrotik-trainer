import { ME } from './build'
import { subjectOf } from './history'
import { seal, short } from './objects'
import type { Commit, Repo, Stash } from './types'

/** Отложенное git хранит двумя обычными коммитами: в одном индекс, в другом папка. Поэтому их видно в git log --all. */
export function stashPair(repo: Repo, { base, files, index, message, author = ME, at }: Stash): { index: Commit; work: Commit } {
  const start = repo.commits[base]!
  const branch = /^(?:WIP on|On) (.+?): /.exec(message)?.[1] ?? 'main'
  const when = at ?? start.at
  const shelf = seal({ parents: [base], files: index, message: `index on ${branch}: ${short(base)} ${subjectOf(start.message)}`, author, at: when })
  // Файлы, о которых git не знал, лежат отдельно и в эту пару не входят.
  const known = Object.fromEntries(Object.entries(files).filter(([path]) => index[path] !== undefined))
  return { index: shelf, work: seal({ parents: [base, shelf.id], files: known, message, author, at: when }) }
}

/** Хранилище, в котором к stash@{0} можно обратиться по имени. Только для чтения. */
export function withStash(repo: Repo): Repo {
  if (repo.stash.length === 0) return repo
  const pairs = repo.stash.map((entry) => stashPair(repo, entry))
  return {
    ...repo,
    commits: { ...repo.commits, ...Object.fromEntries(pairs.flatMap(({ index, work }) => [[index.id, index], [work.id, work]])) },
    tags: { ...repo.tags, stash: pairs[0]!.work.id, ...Object.fromEntries(pairs.map(({ work }, at) => [`stash@{${at}}`, work.id])) },
  }
}
