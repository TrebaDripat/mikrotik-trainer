import { combinedPatch } from '../combined'
import { ambiguous, fatal, isoDate, nowOf, specsOf, type Sub } from '../command'
import { changesOf, linesOf } from '../diff'
import { filesAt, headFiles, headId, mergeBase, resolve } from '../history'
import { blobId, commitText, short, treeEntries, treeId } from '../objects'
import { fileChanges, patchesText, statText } from '../patch'
import { matching, quoted } from '../paths'
import { withStash } from '../stashes'
import { conflictsOf } from '../status'
import type { Commit, Files, Repo } from '../types'

/** Заглянуть внутрь: diff, blame, cat-file. */

export const diff: Sub = {
  manual: {
    about: 'показывает правки построчно: без ключей то, что ещё не в индексе',
    flags: { '--staged': 'то, что в индексе и войдёт в коммит', '--cached': 'то же, что --staged', '--stat': 'только файлы и число строк', '--name-only': 'только имена файлов', '--name-status': 'имена и что с ними стало' },
    args: ['с чем сравнить: ветка, коммит или файл'],
  },
  run: (git) => {
    const { opts, files, ctx } = git
    const repo = withStash(git.repo)
    const revs: string[] = []
    let words = [...opts.rest]
    while (words[0] !== undefined) {
      const [, from = '', dots, to = ''] = /^(.*?)(\.{2,3})(.*)$/.exec(words[0]) ?? []
      const pair = dots ? [resolve(repo, from || 'HEAD'), resolve(repo, to || 'HEAD')] : [resolve(repo, words[0])]
      if (pair.includes(null)) break
      if (dots === '...') pair[0] = mergeBase(repo.commits, pair[0]!, pair[1]!)
      revs.push(...pair.filter((id) => id !== null))
      words = words.slice(1)
    }
    const known = Object.keys({ ...files, ...repo.index, ...headFiles(repo) })
    if (git.paths !== null && words.length > 0) return fatal(`bad revision '${words[0]}'`)
    const specs = specsOf(git, [...words, ...(git.paths ?? [])])
    if (!Array.isArray(specs)) return specs
    const lost = words.findIndex((_, at) => matching(specs[at]!, known).length === 0)
    if (lost >= 0) return ambiguous(words[lost]!)
    const only = (all: Files) => (specs.length === 0 ? all : Object.fromEntries(specs.flatMap((spec) => matching(spec, Object.keys(all))).map((path) => [path, all[path]!])))

    const staged = opts.has('--staged', '--cached')
    // О новых файлах, которых нет ни в индексе, ни в коммите, git diff молчит.
    const work = (before: Files) => Object.fromEntries(Object.entries(files).filter(([path]) => repo.index[path] !== undefined || before[path] !== undefined))
    const before = revs[0] ? filesAt(repo, revs[0]) : staged ? headFiles(repo) : repo.index
    const after = revs[1] ? filesAt(repo, revs[1]) : staged ? repo.index : work(before)
    const open = revs.length === 0 || staged ? Object.keys(only(Object.fromEntries(conflictsOf(repo).map((path) => [path, ''])))) : []
    const calm = (all: Files) => Object.fromEntries(Object.entries(only(all)).filter(([path]) => !open.includes(path)))
    const changes = fileChanges(calm(before), calm(after))
    if (opts.has('--stat')) return { out: statText(changes, ctx.tty) }
    if (opts.has('--name-only')) return { out: changes.map(({ path }) => `${quoted(path)}\n`).join('') }
    if (opts.has('--name-status')) return { out: changes.map(({ path, from, before: old, after: now }) => (from ? `R100\t${quoted(from)}\t${quoted(path)}\n` : `${old === null ? 'A' : now === null ? 'D' : 'M'}\t${quoted(path)}\n`)).join('') }

    const texts = new Map(changes.map((change) => [change.path, patchesText([change], ctx.tty)]))
    for (const path of open) {
      const clash = repo.clashes?.[path]
      const both = !staged && clash && clash.ours !== null && clash.theirs !== null && files[path] !== undefined
      texts.set(path, both ? combinedPatch(path, clash.ours!, clash.theirs!, files[path]!, { working: true, tty: ctx.tty }) : `* Unmerged path ${quoted(path)}\n`)
    }
    return { out: [...texts.keys()].sort().map((path) => texts.get(path)).join('') }
  },
}

/** Чья каждая строка: спускаемся к родителям, пока там есть такая же. */
function authorsOf(repo: Repo, id: string, path: string): Commit[] {
  const owner: Commit[] = []
  const queue: { id: string; lines: [number, number][] }[] = [{ id, lines: linesOf(filesAt(repo, id)[path]!).map((_, at) => [at, at]) }]
  while (queue.length > 0) {
    const { id: at, lines } = queue.pop()!
    const commit = repo.commits[at]!
    const text = linesOf(commit.files[path]!)
    let left = lines
    for (const parent of commit.parents) {
      const old = filesAt(repo, parent)[path]
      if (old === undefined || left.length === 0) continue
      const changes = changesOf(linesOf(old), text)
      const passed: [number, number][] = []
      left = left.filter(([line, final]) => {
        if (changes.some(({ to, put }) => line >= to && line < to + put)) return true
        const shift = changes.filter(({ to, put }) => to + put <= line).reduce((sum, { cut, put }) => sum + cut - put, 0)
        passed.push([line + shift, final])
        return false
      })
      if (passed.length > 0) queue.push({ id: parent, lines: passed })
    }
    for (const [, final] of left) owner[final] = commit
  }
  return owner
}

export const blame: Sub = {
  manual: { about: 'говорит о каждой строке файла, кто и когда её написал', args: ['какой файл'] },
  run: (git) => {
    const { repo, files, opts, paths, ctx } = git
    const words = [...opts.rest, ...(paths ?? [])]
    const [name] = words.slice(-1)
    if (!name) return { err: 'usage: git blame [<options>] [<rev-opts>] [<rev>] [--] <file>\n', code: 129 }
    const specs = specsOf(git, [name])
    if (!Array.isArray(specs)) return specs
    const [path = ''] = specs
    const id = words.length > 1 ? resolve(repo, words[0]!) : headId(repo)
    if (!id) return words.length > 1 ? fatal(`bad revision '${words[0]}'`) : fatal(`no such ref: HEAD`)
    const saved = filesAt(repo, id)[path]
    if (saved === undefined) return fatal(`no such path '${path}' in ${words.length > 1 ? words[0] : 'HEAD'}`)
    const owners = authorsOf(repo, id, path)
    // Без имени коммита blame смотрит на файл в папке: незакоммиченные строки пока ничьи.
    const now = linesOf(words.length > 1 ? saved : (files[path] ?? saved))
    const changes = changesOf(linesOf(saved), now)
    const rows = now.map((line, at) => {
      if (changes.some(({ to, put }) => at >= to && at < to + put)) return { line, mark: '00000000', who: 'Not Committed Yet', when: nowOf(ctx) }
      const commit = owners[at + changes.filter(({ to, put }) => to + put <= at).reduce((sum, { cut, put }) => sum + cut - put, 0)]!
      // Крышечка: дальше истории нет, это самый первый коммит.
      return { line, mark: commit.parents.length === 0 ? `^${short(commit.id)}` : commit.id.slice(0, 8), who: commit.author.replace(/ <.*$/, ''), when: commit.at }
    })
    const width = Math.max(...rows.map(({ who }) => who.length))
    const digits = String(rows.length).length
    return { out: rows.map(({ line, mark, who, when }, at) => `${mark} (${who.padEnd(width)} ${isoDate(when)} ${String(at + 1).padStart(digits)}) ${line.replace(/\n$/, '')}\n`).join('') }
  },
}

type Found = { kind: 'commit'; body: string } | { kind: 'tree'; body: string } | { kind: 'blob'; body: string }

const treeText = (files: Files, dir = '') => treeEntries(files, dir).map(({ name, kind, id }) => `${kind === 'tree' ? '040000 tree' : '100644 blob'} ${id}\t${name}\n`).join('')

/** Объект по имени или по началу отпечатка: коммит, папка или файл. */
function objectOf(repo: Repo, name: string): Found | null {
  const [, rev = '', path] = /^(.*?):(.*)$/.exec(name) ?? []
  const tree = /^(.*)\^\{tree\}$/.exec(name)?.[1]
  const id = resolve(repo, path !== undefined ? rev || 'HEAD' : (tree ?? name))
  if (id && tree !== undefined) return { kind: 'tree', body: treeText(filesAt(repo, id)) }
  if (id && path !== undefined) {
    const files = filesAt(repo, id)
    if (files[path] !== undefined) return { kind: 'blob', body: files[path] }
    const dir = path === '' ? '' : `${path.replace(/\/$/, '')}/`
    return Object.keys(files).some((file) => file.startsWith(dir)) ? { kind: 'tree', body: treeText(files, dir) } : null
  }
  if (id) return { kind: 'commit', body: commitText(repo.commits[id]!) }
  if (!/^[0-9a-f]{4,40}$/.test(name)) return null
  for (const files of [...Object.values(repo.commits).map((commit) => commit.files), repo.index]) {
    for (const [file, body] of Object.entries(files)) {
      if (blobId(body).startsWith(name)) return { kind: 'blob', body }
      for (let cut = file.indexOf('/'); cut >= 0; cut = file.indexOf('/', cut + 1)) if (treeId(files, file.slice(0, cut + 1)).startsWith(name)) return { kind: 'tree', body: treeText(files, file.slice(0, cut + 1)) }
    }
    if (treeId(files).startsWith(name)) return { kind: 'tree', body: treeText(files) }
  }
  return null
}

export const catFile: Sub = {
  manual: { about: 'показывает, что git хранит под этим именем', flags: { '-p': 'само содержимое', '-t': 'что это: commit, tree или blob' }, args: ['имя коммита, папки или файла'] },
  run: ({ repo, opts }) => {
    const [name] = opts.rest
    if (!name || !opts.has('-p', '-t')) return { err: 'usage: git cat-file (-e | -p) <object>\n   or: git cat-file (-t | -s) [--allow-unknown-type] <object>\n', code: 129 }
    const found = objectOf(withStash(repo), name)
    if (!found) return fatal(`Not a valid object name ${name}`)
    return { out: opts.has('-t') ? `${found.kind}\n` : found.body }
  },
}
