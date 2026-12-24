import { absolute, childrenOf, isError, makeDir, nameOf } from '@/core/shell/fs'
import { emptyRepo } from '../build'
import { failed, fatal, notHere, type Git, type Step, type Sub } from '../command'
import { putFiles, putRepo } from '../disk'
import { ancestors, branchOf, headFiles, type Commits } from '../history'
import { objectsIn, short } from '../objects'
import type { Forge, Repo } from '../types'

/** Общий сервер: remote, fetch и clone. */

/** Адрес без имени пользователя: так git называет сервер в ответах. */
export const publicUrl = (url: string) => (url.includes('://') ? url.replace(/:\/\/[^@/]*@/, '://') : url.replace(/^[^@:]*@/, ''))
const place = (url: string) => publicUrl(url).replace(/\/+$/, '').replace(/\.git$/, '')

const NO_ACCESS = 'fatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.\n'

/** Сервер, на который смотрит это имя, или отказ. */
export function serverOf({ ctx, repo }: Pick<Git, 'ctx' | 'repo'>, name: string): Forge | Step {
  const url = repo.remotes?.[name]
  if (!url) return { err: `fatal: '${name}' does not appear to be a git repository\n${NO_ACCESS}`, code: 128 }
  const { forge } = ctx.m
  if (forge && place(forge.url) === place(url)) return forge
  return { err: `тренажёр: до ${place(url)} отсюда не дотянуться. ${forge ? `Здесь есть один общий сервер: ${forge.url}` : 'Общего сервера на этом стенде нет'}\n`, code: 128 }
}

// ---------- сколько едет по сети ----------

export const sizeText = (bytes: number) => (bytes < 1024 ? `${bytes} bytes | ${bytes}.00 KiB/s` : `${(bytes / 1024).toFixed(2)} KiB | ${(bytes / 1024).toFixed(2)} MiB/s`)

/** Новые объекты: коммиты, папки и файлы, которых на той стороне ещё нет. Числа считаны по истории, байты прикинуты. */
export function parcel(commits: Commits, ids: Iterable<string>, known: Iterable<string>) {
  const have = new Map([...known].flatMap((id) => [...objectsIn(commits[id]!.files)]))
  const fresh = new Map<string, number>()
  let old = 0
  for (const id of ids) {
    fresh.set(id, 230)
    const changed = [...objectsIn(commits[id]!.files)].filter(([object]) => !have.has(object))
    for (const [object, size] of changed) fresh.set(object, size)
    const before = commits[id]!.parents[0]
    // Прежние версии изменённых файлов git тоже перебирает: от них он шлёт только разницу.
    if (changed.length > 0 && before && [...known].includes(before)) old += [...objectsIn(commits[before]!.files).keys()].filter((object) => !objectsIn(commits[id]!.files).has(object)).length
  }
  const packed = [...fresh.values()].filter((size) => size >= 50).length
  const bytes = Math.round([...fresh.values()].reduce((sum, size) => sum + size * 0.6 + 12, 32))
  return { count: fresh.size, seen: fresh.size + old, packed, deltas: Math.min(old, Math.max(0, packed - 1)), bytes }
}

// ---------- remote ----------

/** Забыть сервер вместе со всем, что о нём знали: его ветки и пары своих веток. */
function forget(repo: Repo, name: string): Repo {
  const keep = (all: Record<string, string>, refOf: (entry: [string, string]) => string) => Object.fromEntries(Object.entries(all).filter((entry) => !refOf(entry).startsWith(`${name}/`)))
  const { [name]: _, ...remotes } = repo.remotes ?? {}
  return { ...repo, remotes, tracking: keep(repo.tracking, ([ref]) => ref), upstream: keep(repo.upstream, ([, ref]) => ref) }
}

export const remote: Sub = {
  manual: { about: 'показывает, с какими серверами связан проект', flags: { '-v': 'вместе с адресами' } },
  run: ({ repo, opts }) => {
    const all = Object.entries(repo.remotes ?? {}).sort()
    if (['show', 'rename', 'rm', 'prune', 'update', 'set-head', 'set-branches'].includes(opts.rest[0] ?? '')) return notHere(`git remote ${opts.rest[0]} здесь не работает. Есть add, remove, get-url и set-url`)
    if (opts.rest.length > 0) return { err: `error: unknown subcommand: \`${opts.rest[0]}'\n`, code: 129 }
    return { out: all.map(([name, url]) => (opts.has('-v') ? `${name}\t${url} (fetch)\n${name}\t${url} (push)\n` : `${name}\n`)).join('') }
  },
  sub: {
    add: {
      manual: { about: 'связывает проект с сервером', args: ['как назвать: обычно origin', 'адрес'] },
      run: ({ repo, opts: { rest: [name, url] } }) => {
        if (!name || !url) return { err: 'usage: git remote add [<options>] <name> <url>\n', code: 129 }
        if (repo.remotes?.[name]) return failed(`remote ${name} already exists.`, 3)
        return { repo: { ...repo, remotes: { ...repo.remotes, [name]: url } } }
      },
    },
    remove: {
      manual: { about: 'забывает сервер', args: ['какой'] },
      run: ({ repo, opts: { rest: [name = ''] } }) => (repo.remotes?.[name] ? { repo: forget(repo, name) } : failed(`No such remote: '${name}'`, 2)),
    },
    'set-url': {
      manual: { about: 'меняет адрес сервера', args: ['какой сервер', 'новый адрес'] },
      run: ({ repo, opts: { rest: [name = '', url] } }) => {
        if (!repo.remotes?.[name]) return failed(`No such remote '${name}'`, 2)
        return url ? { repo: { ...repo, remotes: { ...repo.remotes, [name]: url } } } : { err: 'usage: git remote set-url [--push] <name> <newurl> [<oldurl>]\n', code: 129 }
      },
    },
    'get-url': {
      manual: { about: 'показывает адрес сервера', args: ['какой'] },
      run: ({ repo, opts: { rest: [name = ''] } }) => (repo.remotes?.[name] ? { out: `${repo.remotes[name]}\n` } : failed(`No such remote '${name}'`, 2)),
    },
  },
}

// ---------- fetch ----------

/** Строка о ветке: « * [new branch]      sale       -> origin/sale». */
export const refLine = (sign: string, what: string, from: string, to: string, note = '') => ` ${sign} ${what.padEnd(17)} ${from} -> ${to}${note}\n`

/** Забрать с сервера то, чего у нас нет. Свои ветки и файлы не трогаем. only - одна ветка, как в git pull origin main. */
export function fetchFrom(repo: Repo, forge: Forge, name: string, { prune = false, only }: { prune?: boolean; only?: string } = {}): { repo: Repo; text: string } {
  const branches = Object.entries(forge.branches).filter(([branch]) => only === undefined || branch === only).sort()
  const width = Math.max(10, ...branches.map(([branch]) => branch.length))
  const tracking = { ...repo.tracking }
  let lines = only === undefined ? '' : refLine('*', 'branch', only.padEnd(width), 'FETCH_HEAD')
  if (prune) {
    for (const ref of Object.keys(tracking)) {
      if (!ref.startsWith(`${name}/`) || forge.branches[ref.slice(name.length + 1)]) continue
      lines += refLine('-', '[deleted]', '(none)'.padEnd(width), ref)
      delete tracking[ref]
    }
  }
  for (const [branch, id] of branches) {
    const ref = `${name}/${branch}`
    const old = tracking[ref]
    tracking[ref] = id
    if (!old) lines += refLine('*', '[new branch]', branch.padEnd(width), ref)
    else if (old !== id) lines += ancestors(forge.commits, [id]).has(old) ? refLine(' ', `${short(old)}..${short(id)}`, branch.padEnd(width), ref) : refLine('+', `${short(old)}...${short(id)}`, branch.padEnd(width), ref, '  (forced update)')
  }
  const got = ancestors(forge.commits, branches.map(([, id]) => id))
  const tags = Object.entries(forge.tags).filter(([tag, id]) => !repo.tags[tag] && got.has(id))
  for (const [tag] of tags) lines += refLine('*', '[new tag]', tag.padEnd(width), tag)
  const commits = { ...repo.commits, ...Object.fromEntries([...got].map((id) => [id, forge.commits[id]!])) }
  return { repo: { ...repo, commits, tracking, tags: { ...repo.tags, ...Object.fromEntries(tags) } }, text: lines && `From ${place(forge.url)}\n${lines}` }
}

/** С какого сервера брать, если его не назвали: с которым связана ветка, иначе origin. */
export const defaultRemote = (repo: Repo) => repo.upstream[branchOf(repo) ?? '']?.split('/')[0] ?? (Object.keys(repo.remotes ?? {}).length === 1 ? Object.keys(repo.remotes!)[0]! : 'origin')

export const fetch: Sub = {
  manual: { about: 'забирает с сервера новые коммиты, но твои файлы и ветки не трогает', flags: { '--prune': 'забыть ветки, которых на сервере уже нет', '-p': 'то же, что --prune', '--all': 'со всех серверов' }, args: ['с какого сервера', 'какую ветку'] },
  run: (git) => {
    const { repo, opts } = git
    if (!opts.rest[0] && Object.keys(repo.remotes ?? {}).length === 0) return fatal('No remote repository specified.  Please, specify either a URL or a\nremote name from which new revisions should be fetched.')
    const [name = defaultRemote(repo), only] = opts.rest
    const server = serverOf(git, name)
    if (!('commits' in server)) return server
    if (only !== undefined && !server.branches[only]) return fatal(`couldn't find remote ref ${only}`)
    const { repo: next, text } = fetchFrom(repo, server, name, { prune: opts.has('--prune', '-p'), only })
    return { repo: next, err: text }
  },
}

// ---------- clone ----------

export const clone: Sub = {
  manual: { about: 'скачивает проект с сервера вместе со всей историей', args: ['адрес', 'в какую папку'] },
  anywhere: ({ ctx, opts }) => {
    const { m, user } = ctx
    const [url, target] = opts.rest
    if (!url) return { err: 'fatal: You must specify a repository to clone.\n\nusage: git clone [<options>] [--] <repo> [<dir>]\n', code: 129 }
    const name = target ?? nameOf(place(url).replace(':', '/'))
    const folder = absolute(m, name)
    if (m.disk[folder] && (m.disk[folder].kind !== 'dir' || childrenOf(m.disk, folder).length > 0)) return fatal(`destination path '${name}' already exists and is not an empty directory.`)
    const { forge } = m
    if (!forge || place(forge.url) !== place(url)) return { err: `тренажёр: до ${place(url)} отсюда не дотянуться. ${forge ? `Здесь есть один общий сервер: ${forge.url}` : 'Общего сервера на этом стенде нет'}\n`, code: 128 }
    const made = m.disk[folder] ? m : makeDir(m, folder, user)
    if (isError(made)) return fatal(`could not create work tree dir '${name}': Permission denied`)

    const main = 'main' in forge.branches ? 'main' : Object.keys(forge.branches)[0]
    const start: Repo = { ...emptyRepo(main), remotes: { origin: url }, config: {} }
    const lead = `Cloning into '${name}'...\n`
    if (!main) return { m: putRepo(made, folder, start, user), err: `${lead}warning: You appear to have cloned an empty repository.\n` }
    const { repo: got } = fetchFrom(start, forge, 'origin')
    const id = forge.branches[main]!
    const ready: Repo = { ...got, branches: { [main]: id }, upstream: { [main]: `origin/${main}` }, remoteHead: `origin/${main}`, reflog: [{ commit: id, text: `clone: from ${publicUrl(url)}` }] }
    const repo = { ...ready, index: headFiles(ready) }
    const { count, packed, deltas, bytes } = parcel(repo.commits, Object.keys(repo.commits), [])
    const share = Math.max(deltas, Math.floor(packed / 4))
    const progress = ctx.tty
      ? `remote: Enumerating objects: ${count}, done.\nremote: Counting objects: 100% (${count}/${count}), done.\nremote: Compressing objects: 100% (${packed}/${packed}), done.\nremote: Total ${count} (delta ${share}), reused 0 (delta 0), pack-reused 0 (from 0)\nReceiving objects: 100% (${count}/${count}), ${sizeText(bytes)}, done.\n${share > 0 ? `Resolving deltas: 100% (${share}/${share}), done.\n` : ''}`
      : ''
    return { m: putRepo(putFiles(made, folder, headFiles(repo), user), folder, repo, user), err: lead + progress }
  },
}
