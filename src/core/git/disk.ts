import { childrenOf, nameOf, parentOf } from '@/core/shell/fs'
import { folder as dir, text, withFiles, withoutFiles } from '@/core/shell/machine'
import type { Machine } from '@/core/shell/types'
import { configText } from './config'
import { subjectOf } from './history'
import { rebaseDone } from './replay'
import type { Files, Repo } from './types'

/** Связь хранилища с диском: файлы проекта и папка .git. */

/** Файлы проекта с диска, без .git и без чужих хранилищ, которые лежат внутри. */
export function folderFiles(m: Machine, folder: string): Files {
  const prefix = `${folder}/`
  const inner = Object.keys(m.disk).filter((path) => path.startsWith(prefix) && path.endsWith('/.git')).map((path) => (path === `${prefix}.git` ? `${path}/` : path.slice(0, -'.git'.length)))
  return Object.fromEntries(Object.entries(m.disk).flatMap(([path, node]) => (node.kind === 'file' && path.startsWith(prefix) && !inner.some((at) => path.startsWith(at)) ? [[path.slice(prefix.length), node.text]] : [])))
}

/** Привести папку проекта к этим файлам. Трогаем только то, что отличается: у остального время и права прежние. */
export function putFiles(m: Machine, folder: string, files: Files, owner: string): Machine {
  const now = folderFiles(m, folder)
  const gone = Object.keys(now).filter((path) => files[path] === undefined).map((path) => `${folder}/${path}`)
  const changed = Object.keys(files).filter((path) => files[path] !== now[path])
  if (gone.length + changed.length === 0) return m
  let next = withoutFiles(m, ...gone)
  // Пустых папок git не хранит и убирает их за собой. Ту, в которой стоит человек, оставляет.
  for (const path of gone) {
    for (let at = parentOf(path); at !== folder && next.disk[at] && childrenOf(next.disk, at).length === 0 && !`${m.cwd}/`.startsWith(`${at}/`); at = parentOf(at)) next = withoutFiles(next, at)
  }
  return withFiles(
    next,
    Object.fromEntries(
      changed.map((path) => {
        const old = m.disk[`${folder}/${path}`]
        return [`${folder}/${path}`, text(files[path]!, old ? { owner: old.owner, group: old.group, mode: old.mode } : { owner })]
      }),
    ),
  )
}

/** Файлы, которые git открывает в редакторе: их пишет человек. */
export const EDITED = ['COMMIT_EDITMSG', 'MERGE_MSG']

/** Что видно внутри .git. Здесь только то, что стоит увидеть глазами: ветка - это файл с одним именем коммита. */
function dotGit(repo: Repo): Files {
  const refs = (kind: string, all: Record<string, string>) => Object.entries(all).map(([name, id]) => [`refs/${kind}/${name}`, `${id}\n`] as const)
  return {
    HEAD: 'branch' in repo.head ? `ref: refs/heads/${repo.head.branch}\n` : `${repo.head.commit}\n`,
    config: configText(repo),
    ...Object.fromEntries([...refs('heads', repo.branches), ...refs('remotes', repo.tracking), ...refs('tags', repo.tags)]),
    ...(repo.pending?.kind === 'rebase' && { 'rebase-merge/done': rebaseDone(repo).map((id) => `pick ${id} ${subjectOf(repo.commits[id]!.message)}\n`).join('') }),
  }
}

const bodyAt = (m: Machine, path: string) => {
  const node = m.disk[path]
  return node?.kind === 'file' ? node.text : null
}

export function putRepo(m: Machine, folder: string, repo: Repo, owner: string): Machine {
  const root = `${folder}/.git`
  const want = dotGit(repo)
  const who = { owner: m.disk[root]?.owner ?? owner }
  const stale = Object.keys(m.disk).filter((path) => path.startsWith(`${root}/`) && m.disk[path]!.kind === 'file' && want[path.slice(root.length + 1)] === undefined && !EDITED.includes(nameOf(path)))
  const changed = Object.entries(want).filter(([path, body]) => bodyAt(m, `${root}/${path}`) !== body)
  const next = withFiles(withoutFiles(m, ...stale), {
    ...(m.disk[root] ? {} : { [root]: dir(who), [`${root}/refs/heads`]: dir(who) }),
    ...Object.fromEntries(changed.map(([path, body]) => [`${root}/${path}`, text(body, who)])),
  })
  return { ...next, repos: { ...m.repos, [folder]: repo } }
}

/** Папка проекта, внутри которой стоим: ближайшая вверх, где лежит .git. */
export function rootOf(m: Machine, cwd = m.cwd): string | null {
  for (let at = cwd; ; at = parentOf(at)) {
    if (m.disk[at === '/' ? '/.git' : `${at}/.git`]?.kind === 'dir') return at
    if (at === '/') return null
  }
}

/** Папку проекта могли удалить, перенести или скопировать. История едет вместе с .git: узнаём её по содержимому. */
export function settleRepos(m: Machine, root: string | null): Machine {
  let repos = m.repos
  if (root && !repos[root]) {
    const same = (repo: Repo) => Object.entries(dotGit(repo)).every(([path, body]) => bodyAt(m, `${root}/.git/${path}`) === body)
    const from = Object.keys(repos).find((at) => same(repos[at]!))
    if (from) repos = { ...repos, [root]: repos[from]! }
  }
  const alive = Object.entries(repos).filter(([at]) => m.disk[`${at}/.git`])
  if (repos === m.repos && alive.length === Object.keys(repos).length) return m
  return { ...m, repos: Object.fromEntries(alive) }
}
