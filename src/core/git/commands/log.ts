import { cyan, green, red, yellow } from '@/shared/bench/ansi'
import { drawing } from '../ascii'
import { combinedPatch } from '../combined'
import { ambiguous, fatal, gitDate, specsOf, type Git, type Step, type Sub } from '../command'
import { ancestors, branchOf, filesAt, headId, mergeBase, refsOf, resolve, subjectOf, topo, walk } from '../history'
import { short } from '../objects'
import { fileChanges, patchesText, statText } from '../patch'
import { matching } from '../paths'
import { stashPair, withStash } from '../stashes'
import type { Commit, Files, Repo } from '../types'

/** История словами: log, show, reflog. */

/** Метки рядом с коммитом: (HEAD -> main, tag: v1.0.0, origin/main). Git ставит их сам, когда ответ идёт на экран. */
function labelsOf(repo: Repo, tty: boolean): Map<string, string> {
  const paint = (color: (text: string) => string, text: string) => (tty ? color(text) : text)
  const names = new Map<string, string[]>()
  const put = (id: string, text: string) => names.set(id, [...(names.get(id) ?? []), text])
  const [here, branch] = [headId(repo), branchOf(repo)]
  if (here) put(here, branch === null ? paint(cyan, 'HEAD') : `${paint(cyan, 'HEAD -> ')}${paint(green, branch)}`)
  const refs = refsOf(repo).reverse()
  const tags = refs.filter(({ kind }) => kind === 'tag')
  for (const { id, text } of tags) put(id, paint(yellow, `tag: ${text}`))
  if (repo.stash[0]) put(stashPair(repo, repo.stash[0]).work.id, paint(red, 'refs/stash'))
  for (const { id, text, kind } of refs) {
    if (kind === 'remote') put(id, paint(red, text))
    if (kind === 'branch' && text !== branch) put(id, paint(green, text))
  }
  return new Map([...names].map(([id, list]) => [id, ` ${paint(yellow, '(')}${list.join(paint(yellow, ', '))}${paint(yellow, ')')}`]))
}

const indented = (message: string) => message.split('\n').map((line) => `    ${line}`)

/** Одна запись: строки без перевода на конце. extra - разница или столбики под подписью. */
function entry(commit: Commit, { oneline, label = '', extra = '', tty }: { oneline: boolean; label?: string; extra?: string; tty: boolean }): string[] {
  const { id, parents, author, at, message } = commit
  const paint = (text: string) => (tty ? yellow(text) : text)
  const tail = extra ? extra.replace(/\n$/, '').split('\n') : []
  if (oneline) return [`${paint(short(id))}${label} ${subjectOf(message)}`, ...tail]
  return [`${paint(`commit ${id}`)}${label}`, ...(parents.length > 1 ? [`Merge: ${parents.map(short).join(' ')}`] : []), `Author: ${author}`, `Date:   ${gitDate(at)}`, '', ...indented(message), ...(tail.length > 0 ? ['', ...tail] : [])]
}

interface Range {
  starts: string[]
  hidden: Set<string>
  specs: string[]
}

/** Слова после log и diff: коммиты, отрезки main..origin/main и пути. */
function rangeOf(git: Git, repo: Repo, words: string[]): Range | Step {
  const starts: string[] = []
  const hide: string[] = []
  const paths = [...(git.paths ?? [])]
  for (const [at, word] of words.entries()) {
    const [, from = '', dots, to = ''] = /^(.*?)(\.{2,3})(.*)$/.exec(word) ?? []
    if (dots) {
      const [a, b] = [resolve(repo, from || 'HEAD'), resolve(repo, to || 'HEAD')]
      if (!a || !b) return ambiguous(word)
      starts.push(b, ...(dots === '...' ? [a] : []))
      const base = dots === '...' ? mergeBase(repo.commits, a, b) : a
      if (base) hide.push(base)
      continue
    }
    const id = resolve(repo, word.replace(/^\^/, ''))
    if (id) (word.startsWith('^') ? hide : starts).push(id)
    else {
      const known = Object.keys({ ...git.files, ...repo.index })
      const rest = words.slice(at)
      const specs = specsOf(git, rest)
      if (!Array.isArray(specs)) return ambiguous(word)
      const lost = rest[specs.findIndex((spec) => matching(spec, known).length === 0)]
      if (git.paths !== null || lost !== undefined) return git.paths !== null ? fatal(`bad revision '${word}'`) : ambiguous(lost!)
      paths.push(...rest)
      break
    }
  }
  const specs = specsOf(git, paths)
  return Array.isArray(specs) ? { starts, hidden: ancestors(repo.commits, hide), specs } : specs
}

/** Только коммиты, тронувшие эти файлы. Родителями становятся ближайшие из оставшихся: линии не рвутся. */
function touching(repo: Repo, specs: string[], hidden: Set<string>): { commits: Record<string, Commit>; seek: (id: string) => string | null } {
  const seen = new Map<string, string>()
  const look = (id: string | undefined) => {
    if (!id) return ''
    const files = filesAt(repo, id)
    if (!seen.has(id)) seen.set(id, JSON.stringify([...new Set(specs.flatMap((spec) => matching(spec, Object.keys(files))))].sort().map((path) => [path, files[path]])).replace(/^\[\]$/, ''))
    return seen.get(id)!
  }
  const seek = (from: string): string | null => {
    let id: string | undefined = from
    while (id && !hidden.has(id)) {
      const { parents }: Commit = repo.commits[id]!
      if (parents.length === 0) return look(id) ? id : null
      const same: string | undefined = parents.find((parent) => look(parent) === look(id))
      if (!same) return id
      id = same
    }
    return id ?? null
  }
  const commits = Object.fromEntries(Object.values(repo.commits).map((commit) => [commit.id, { ...commit, parents: [...new Set(commit.parents.map(seek).filter((id) => id !== null))] }]))
  return { commits, seek }
}

/** Что показать под подписью: разницу или столбики. У слияния показывают только места, где итог не совпал ни с одной стороной. */
function extraText(repo: Repo, commit: Commit, view: { patch: boolean; stat: boolean; merges: boolean; tty: boolean }, specs: string[] = []): string {
  const only = (files: Files) => (specs.length === 0 ? files : Object.fromEntries(specs.flatMap((spec) => matching(spec, Object.keys(files))).map((path) => [path, files[path]!])))
  const [mine, theirs] = commit.parents
  const before = only(filesAt(repo, mine))
  const after = only(commit.files)
  if (theirs && !view.merges) return ''
  if (view.stat) return statText(fileChanges(before, after), view.tty)
  if (!view.patch) return ''
  if (!theirs) return patchesText(fileChanges(before, after), view.tty)
  const other = only(filesAt(repo, theirs))
  return Object.keys(after).sort().map((path) => (after[path] === before[path] || after[path] === other[path] ? '' : combinedPatch(path, before[path] ?? '', other[path] ?? '', after[path]!, { tty: view.tty }))).join('')
}

const VIEW = { '--oneline': 'по строке на коммит', '--stat': 'какие файлы и сколько строк', '-p': 'вместе с самими правками', '--patch': 'то же, что -p' }

export const log: Sub = {
  manual: {
    about: 'показывает историю: кто, когда и что менял',
    flags: { ...VIEW, '--graph': 'нарисовать ветки линиями', '--all': 'все ветки, а не только эта', '-n': 'сколько последних коммитов', '--decorate': 'подписать ветки и теги', '--reverse': 'сначала старые' },
    takes: ['-n'],
    args: ['какая ветка, отрезок main..origin/main или файл'],
  },
  run: (git) => {
    const { opts, ctx } = git
    const { tty } = ctx
    const repo = withStash(git.repo)
    const range = rangeOf(git, repo, opts.rest)
    if (!('starts' in range)) return range
    const here = headId(repo)
    const all = opts.has('--all') ? [...refsOf(git.repo).map(({ id }) => id), ...(git.repo.stash[0] ? [stashPair(git.repo, git.repo.stash[0]).work.id] : []), here] : []
    const asked = [...range.starts, ...all].filter((id) => id !== null)
    if (asked.length === 0 && !opts.has('--all')) {
      if (!here) return fatal(`your current branch '${branchOf(repo) ?? 'HEAD'}' does not have any commits yet`)
      asked.push(here)
    }
    const found = range.specs.length > 0 ? touching(repo, range.specs, range.hidden) : { commits: repo.commits, seek: (id: string) => id }
    let list = walk(found.commits, asked.map(found.seek).filter((id) => id !== null), range.hidden)
    const parentsOf = ({ parents }: Commit) => parents.filter((id) => !range.hidden.has(id))
    if (opts.has('--graph')) {
      if (opts.has('--reverse')) return fatal("options '--reverse' and '--graph' cannot be used together")
      list = topo(list, parentsOf)
    }
    if (opts.has('-n')) list = list.slice(0, Math.max(0, Number(opts.get('-n')) || 0))
    if (opts.has('--reverse')) list.reverse()

    const labels = tty || opts.has('--decorate') ? labelsOf(git.repo, tty) : new Map<string, string>()
    const oneline = opts.has('--oneline')
    const view = { patch: opts.has('-p', '--patch'), stat: opts.has('--stat'), merges: false, tty }
    const blocks = list.map(({ id }) => entry(repo.commits[id]!, { oneline, tty, label: labels.get(id), extra: extraText(repo, repo.commits[id]!, view, range.specs) }))
    if (!opts.has('--graph')) return { out: blocks.length === 0 ? '' : `${blocks.map((lines) => lines.join('\n')).join(oneline ? '\n' : '\n\n')}\n` }

    const graph = drawing((id) => parentsOf(found.commits[id]!))
    const out: string[] = []
    for (const [at, { id }] of list.entries()) {
      graph.update(id)
      if (at > 0 && !oneline) out.push(graph.gap())
      const [first = '', ...rest] = blocks[at]!
      for (let row = graph.line(); ; row = graph.line()) {
        out.push(row.commit ? row.text + first : row.text)
        if (row.commit) break
      }
      for (const line of rest) out.push(graph.line().text + line)
      while (!graph.done()) out.push(graph.line().text)
    }
    return { out: out.map((line) => `${line}\n`).join('') }
  },
}

export const show: Sub = {
  manual: { about: 'показывает один коммит: подпись и что он поменял', flags: VIEW, args: ['какой коммит, тег или файл из него: HEAD~1:app.py'] },
  run: (git) => {
    const { opts, ctx } = git
    const repo = withStash(git.repo)
    if (!headId(repo) && opts.rest.length === 0) return fatal(`your current branch '${branchOf(repo) ?? 'HEAD'}' does not have any commits yet`)
    const specs = specsOf(git, git.paths ?? [])
    if (!Array.isArray(specs)) return specs
    const labels = ctx.tty ? labelsOf(git.repo, true) : new Map<string, string>()
    const oneline = opts.has('--oneline')
    const out: string[] = []
    for (const word of opts.rest.length > 0 ? opts.rest : ['HEAD']) {
      const cut = word.indexOf(':')
      const id = resolve(repo, cut >= 0 ? word.slice(0, cut) || 'HEAD' : word)
      if (!id) return cut >= 0 ? fatal(`invalid object name '${word.slice(0, cut)}'.`) : ambiguous(word)
      if (cut >= 0) {
        const path = word.slice(cut + 1)
        const body = filesAt(repo, id)[path]
        if (body === undefined) return fatal(`path '${path}' ${git.files[path] === undefined ? 'does not exist' : 'exists on disk, but not'} in '${word.slice(0, cut)}'`)
        out.push(body)
        continue
      }
      const note = repo.tagNotes?.[word]
      if (note) out.push(`${ctx.tty ? yellow(`tag ${word}`) : `tag ${word}`}\nTagger: ${note.author}\nDate:   ${gitDate(note.at)}\n\n${note.message}\n`)
      const commit = repo.commits[id]!
      const lines = entry(commit, { oneline, tty: ctx.tty, label: labels.get(id), extra: extraText(repo, commit, { patch: true, stat: opts.has('--stat'), merges: true, tty: ctx.tty }, specs) })
      out.push(`${lines.join('\n')}\n`)
    }
    return { out: out.join(oneline ? '' : '\n') }
  },
}

export const reflog: Sub = {
  manual: { about: 'помнит, где ты побывал: по нему находят потерянные коммиты', flags: { '-n': 'сколько последних записей' }, takes: ['-n'], args: ['чей журнал, здесь только HEAD'] },
  run: ({ repo, opts, ctx }) => {
    const [name] = opts.rest.filter((word) => word !== 'show')
    if (name && name !== 'HEAD') return { err: 'тренажёр: здесь есть только журнал HEAD. У настоящего git свой журнал и у каждой ветки\n', code: 1 }
    const labels = ctx.tty ? labelsOf(repo, true) : new Map<string, string>()
    const paint = (text: string) => (ctx.tty ? yellow(text) : text)
    const list = opts.has('-n') ? repo.reflog.slice(0, Number(opts.get('-n')) || 0) : repo.reflog
    return { out: list.map(({ commit, text }, at) => `${paint(short(commit))}${labels.get(commit) ?? ''} HEAD@{${at}}: ${text}\n`).join('') }
  },
}
