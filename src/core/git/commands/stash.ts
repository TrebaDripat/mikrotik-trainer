import { blocked, fatal, hardFiles, isStep, noted, notHere, nowOf, shownIn, signer, takeTree, type Git, type Step, type Sub } from '../command'
import { branchOf, filesAt, headFiles, headId, subjectOf } from '../history'
import { mergeTrees } from '../merge'
import { short } from '../objects'
import { fileChanges, patchesText, statText } from '../patch'
import { stashPair } from '../stashes'
import { conflictsOf, statusOf, statusText } from '../status'
import type { Files, Repo, Stash } from '../types'

/** Отложить незакоммиченное на полку и достать обратно. */

const pickFiles = (files: Files, fits: (path: string) => boolean): Files => Object.fromEntries(Object.entries(files).filter(([path]) => fits(path)))

/** Запись по имени: stash@{1} или просто 1. */
function entryOf(repo: Repo, word = 'stash@{0}'): { at: number; entry: Stash } | Step {
  if (repo.stash.length === 0) return { err: 'No stash entries found.\n', code: 1 }
  const number = /^(?:stash@\{)?(\d+)\}?$/.exec(word)?.[1]
  if (number === undefined) return { err: `error: ${word} is not a valid reference\n`, code: 1 }
  const entry = repo.stash[Number(number)]
  return entry ? { at: Number(number), entry } : fatal(`log for 'stash' only has ${repo.stash.length} entries`)
}

const push: Sub = {
  manual: { about: 'откладывает незакоммиченные правки, папка становится как в последнем коммите', flags: { '-m': 'подпись, чтобы потом узнать', '-u': 'вместе с новыми файлами', '--include-untracked': 'то же, что -u' }, takes: ['-m'] },
  run: (git) => {
    const { repo, files, opts, ctx } = git
    if (opts.rest.length > 0 || git.paths) return notHere('git stash здесь откладывает все правки сразу, без выбора файлов')
    const here = headId(repo)
    if (!here) return { err: 'You do not have the initial commit yet\n', code: 1 }
    if (conflictsOf(repo).length > 0) return { err: `${conflictsOf(repo).map((path) => `${path}: needs merge\n`).join('')}`, code: 1 }
    const { staged, unstaged, untracked } = statusOf(repo, files)
    const extra = opts.has('-u', '--include-untracked') ? untracked : []
    if (staged.length + unstaged.length + extra.length === 0) return { out: 'No local changes to save\n' }
    const who = signer(git)
    if (isStep(who)) return who
    const place = branchOf(repo) ?? '(no branch)'
    const note = opts.get('-m')
    const message = note === undefined ? `WIP on ${place}: ${short(here)} ${subjectOf(repo.commits[here]!.message)}` : `On ${place}: ${note}`
    const entry: Stash = { base: here, files: pickFiles(files, (path) => repo.index[path] !== undefined || extra.includes(path)), index: repo.index, message, author: who.who, at: nowOf(ctx) }
    const rest = pickFiles(files, (path) => !extra.includes(path))
    return {
      repo: noted({ ...repo, stash: [entry, ...repo.stash], index: headFiles(repo) }, here, 'reset: moving to HEAD'),
      files: hardFiles(repo, rest, headFiles(repo)),
      out: `Saved working directory and index state ${message}\n`,
    }
  },
}

/** Наложить отложенное на то, что есть сейчас. */
function unshelve(git: Git, drop: boolean): Step {
  const { repo, files, opts, ctx } = git
  const found = entryOf(repo, opts.rest[0])
  if (!('entry' in found)) return found
  const { at, entry } = found
  if (conflictsOf(repo).length > 0) return { err: `${conflictsOf(repo).map((path) => `${path}: needs merge\n`).join('')}`, code: 1 }
  const extra = pickFiles(entry.files, (path) => entry.index[path] === undefined)
  const base = filesAt(repo, entry.base)
  const merged = mergeTrees(base, repo.index, pickFiles(entry.files, (path) => entry.index[path] !== undefined), { ours: 'Updated upstream', theirs: 'Stashed changes' })
  const taken = takeTree(repo.index, repo.index, files, merged.files)
  const reason = blocked(taken, 'merge')
  const kept = 'The stash entry is kept in case you need it again.\n'
  if (reason) return { err: reason + kept, code: 1 }
  const busy = Object.keys(extra).filter((path) => files[path] !== undefined)
  if (busy.length > 0) return { err: `${busy.map((path) => `${path} already exists, no checkout\n`).join('')}error: could not restore untracked files from stash\n${kept}`, code: 1 }
  const clashes = Object.keys(merged.clashes)
  // Правки возвращаются в папку, а в индекс - только новые файлы: иначе git их потерял бы из виду.
  const fresh = pickFiles(merged.files, (path) => repo.index[path] === undefined && !clashes.includes(path))
  const index = opts.has('--index') && clashes.length === 0 ? mergeTrees(base, repo.index, entry.index, { ours: 'HEAD', theirs: 'stash' }).files : { ...repo.index, ...fresh }
  const next: Repo = { ...repo, index, ...(clashes.length > 0 && { clashes: merged.clashes }), stash: drop && clashes.length === 0 ? repo.stash.filter((_, number) => number !== at) : repo.stash }
  const folder = { ...taken.files, ...extra }
  const said = merged.log + statusText(next, folder, { shown: shownIn(git), tty: ctx.tty })
  if (clashes.length > 0) return { repo: next, files: folder, out: said + kept, code: 1 }
  return { repo: next, files: folder, out: said + (drop ? dropped(repo, at) : '') }
}

const dropped = (repo: Repo, at: number) => `Dropped refs/stash@{${at}} (${stashPair(repo, repo.stash[at]!).work.id})\n`

const WHICH = ['какую запись: stash@{0} — самая свежая']

export const stash: Sub = {
  manual: { about: 'откладывает незакоммиченные правки в сторону', flags: push.manual.flags, takes: push.manual.takes },
  run: (git) => (['save', 'branch', 'create', 'store'].includes(git.opts.rest[0] ?? '') ? notHere(`git stash ${git.opts.rest[0]} здесь не работает. Есть push, list, pop, apply, show, drop, clear`) : git.opts.rest.length > 0 ? fatal(`subcommand wasn't specified; 'push' can't be assumed due to unexpected token '${git.opts.rest[0]}'`) : push.run!(git)),
  sub: {
    push,
    list: { manual: { about: 'что лежит на полке' }, run: ({ repo }) => ({ out: repo.stash.map(({ message }, at) => `stash@{${at}}: ${message}\n`).join('') }) },
    pop: { manual: { about: 'достаёт правки обратно и убирает запись', flags: { '--index': 'вернуть и то, что было в индексе' }, args: WHICH }, run: (git) => unshelve(git, true) },
    apply: { manual: { about: 'достаёт правки, а запись оставляет', flags: { '--index': 'вернуть и то, что было в индексе' }, args: WHICH }, run: (git) => unshelve(git, false) },
    show: {
      manual: { about: 'какие файлы отложены', flags: { '-p': 'вместе с самими правками' }, args: WHICH },
      run: ({ repo, opts, ctx }) => {
        const found = entryOf(repo, opts.rest[0])
        if (!('entry' in found)) return found
        const changes = fileChanges(filesAt(repo, found.entry.base), stashPair(repo, found.entry).work.files)
        return { out: opts.has('-p') ? patchesText(changes, ctx.tty) : statText(changes, ctx.tty) }
      },
    },
    drop: {
      manual: { about: 'выбрасывает запись', args: WHICH },
      run: ({ repo, opts }) => {
        const found = entryOf(repo, opts.rest[0])
        if (!('entry' in found)) return found
        return { repo: { ...repo, stash: repo.stash.filter((_, at) => at !== found.at) }, out: dropped(repo, found.at) }
      },
    },
    clear: { manual: { about: 'выбрасывает всё, что отложено' }, run: ({ repo }) => ({ repo: { ...repo, stash: [] } }) },
  },
}
