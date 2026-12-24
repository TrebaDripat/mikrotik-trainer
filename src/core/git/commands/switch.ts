import { ambiguous, blocked, fatal, hardFiles, hint, noted, specsOf, takeTree, type Git, type Step, type Sub } from '../command'
import { ancestors, branchOf, filesAt, headFiles, headId, refsOf, resolve, subjectOf, walk } from '../history'
import { short } from '../objects'
import { matching } from '../paths'
import { conflictsOf, trackingText } from '../status'
import type { Files, Repo } from '../types'
import { createBranch } from './branch'
import { putBack } from './undo'

/** Перейти в другое место истории: switch и checkout. */

interface Goal {
  /** Ветка, на которую встать; без неё HEAD смотрит прямо на коммит. */
  branch?: string
  id: string | null
  /** Как цель назвали: это слово останется в reflog. */
  name: string
  /** Ветку завели этой же командой или переставили сюда готовую. */
  fresh?: 'new' | 'reset'
}

/** Коммиты, которые останутся без ветки, если отсюда уйти. */
function leaving(repo: Repo, here: string, next: string | null): string {
  const lost = walk(repo.commits, [here], ancestors(repo.commits, [...refsOf(repo).map(({ id }) => id), next]))
  if (lost.length === 0) return `Previous HEAD position was ${short(here)} ${subjectOf(repo.commits[here]!.message)}\n`
  const row = (at: number) => `  ${short(lost[at]!.id)} ${subjectOf(lost[at]!.message)}\n`
  const more = lost.length - 4
  const list = lost.slice(0, 4).map((_, at) => row(at)).join('') + (more === 1 ? row(4) : more > 1 ? ` ... and ${more} more.\n` : '')
  const one = lost.length === 1
  return `Warning: you are leaving ${lost.length} commit${one ? '' : 's'} behind, not connected to\nany of your branches:\n\n${list}\nIf you want to keep ${one ? 'it' : 'them'} by creating a new branch, this may be a good time\nto do so with:\n\n git branch <new-branch-name> ${short(here)}\n\n`
}

/** Какие правки едут с собой: буква и файл. */
function carried(target: Files, index: Files, files: Files): string {
  return [...new Set([...Object.keys(target), ...Object.keys(index)])]
    .filter((path) => index[path] !== target[path] || files[path] !== index[path])
    .sort()
    .map((path) => `${target[path] === undefined ? 'A' : files[path] === undefined || index[path] === undefined ? 'D' : 'M'}\t${path}\n`)
    .join('')
}

const DETACHED = (name: string) => `Note: switching to '${name}'.

You are in 'detached HEAD' state. You can look around, make experimental
changes and commit them, and you can discard any commits you make in this
state without impacting any branches by switching back to a branch.

If you want to create a new branch to retain commits you create, you may
do so (now or later) by using -c with the switch command. Example:

  git switch -c <new-branch-name>

Or undo this operation with:

  git switch -

Turn off this advice by setting config variable advice.detachedHead to false

`

export function goTo({ repo, files }: Pick<Git, 'repo' | 'files'>, goal: Goal, { force = false, advice = false, before = '', brief = false } = {}): Step {
  const [here, from] = [headId(repo), branchOf(repo)]
  const target = filesAt(repo, goal.id)
  const taken = force ? { index: target, files: hardFiles(repo, files, target), dirty: [], untracked: [] } : takeTree(headFiles(repo), repo.index, files, target)
  const reason = blocked(taken, 'checkout')
  if (reason) return { err: reason, code: 1 }
  const head = goal.branch === undefined ? { commit: goal.id! } : { branch: goal.branch }
  let next: Repo = { ...repo, head, index: taken.index }
  if (goal.id) next = noted(next, goal.id, `checkout: moving from ${from ?? here ?? 'HEAD'} to ${goal.name}`)
  const left = from === null && here && here !== goal.id ? leaving(repo, here, goal.id) : ''
  const said = goal.branch === undefined ? `${advice && from !== null ? DETACHED(goal.name) : ''}HEAD is now at ${short(goal.id!)} ${subjectOf(repo.commits[goal.id!]!.message)}\n` : goal.fresh === 'new' ? `Switched to a new branch '${goal.branch}'\n` : goal.fresh ? `${goal.branch === from ? 'Reset' : 'Switched to and reset'} branch '${goal.branch}'\n` : goal.branch === from ? `Already on '${goal.branch}'\n` : `Switched to branch '${goal.branch}'\n`
  return { repo: next, files: taken.files, err: left + before + said, out: brief ? '' : carried(target, taken.index, taken.files) + (goal.branch && !goal.fresh ? trackingText(next, goal.branch) : ''), code: 0 }
}

/** «-» - ветка или коммит, где были до этого. */
function previous(repo: Repo): string | null {
  const text = repo.reflog.find((entry) => entry.text.startsWith('checkout: moving from '))?.text
  return text ? (/moving from (\S+) to /.exec(text)?.[1] ?? null) : null
}

/** Завести ветку и сразу встать на неё. */
function startBranch(git: Git, name: string, start: string | undefined, again: boolean, lost?: (word: string) => string): Step {
  if (!headId(git.repo) && start === undefined) return { repo: { ...git.repo, head: { branch: name } }, err: `Switched to a new branch '${name}'\n` }
  const made = createBranch(git.repo, name, start, again, lost)
  if (!made.repo) return made
  // Правки остаются как есть: ветка пока смотрит на то же место.
  return goTo({ ...git, repo: made.repo }, { branch: name, id: made.repo.branches[name]!, name, fresh: git.repo.branches[name] ? 'reset' : 'new' }, { before: made.out, brief: start === undefined })
}

/** Своей ветки нет, а на сервере есть одна такая: завести свою и связать. */
function fromServer(git: Git, name: string): Step | null {
  const pair = Object.keys(git.repo.tracking).filter((ref) => ref.slice(ref.indexOf('/') + 1) === name)
  return pair.length === 1 ? startBranch(git, name, pair[0], false) : null
}

const BUSY = { merge: 'merging', rebase: 'rebasing', 'cherry-pick': 'cherry-picking', revert: 'reverting' }

export const switchTo: Sub = {
  manual: { about: 'переходит на другую ветку', flags: { '-c': 'завести новую ветку и сразу перейти', '-C': 'то же, даже если такая уже есть', '--detach': 'встать прямо на коммит, без ветки', '--discard-changes': 'выбросить незакоммиченные правки' }, takes: ['-c', '-C'], args: ['на какую; «-» значит «где был до этого»'] },
  run: (git) => {
    const { repo, opts } = git
    const [first] = opts.rest
    if (repo.pending) return fatal(`cannot switch branch while ${BUSY[repo.pending.kind]}\nConsider "git ${repo.pending.kind} --quit" or "git worktree add".`)
    if (conflictsOf(repo).length > 0) return needsMerge(repo)
    const warning = repo.bisect ? 'warning: you are switching branch while bisecting\n' : ''
    const say = (step: Step): Step => ({ ...step, err: warning + (step.err ?? '') })
    const name = opts.get('-c', '-C')
    if (name !== undefined) return say(startBranch(git, name, first, opts.has('-C'), (word) => `invalid reference: ${word}`))
    if (!first) return fatal('missing branch or commit argument')
    const word = first === '-' ? previous(repo) : first
    if (!word) return fatal(`invalid reference: ${first}`)
    const force = opts.has('--discard-changes')
    if (repo.branches[word] && !opts.has('--detach')) return say(goTo(git, { branch: word, id: repo.branches[word], name: word }, { force }))
    const id = resolve(repo, word)
    if (id && (opts.has('--detach') || first === '-')) return say(goTo(git, { id, name: word }, { force }))
    if (!id) return (opts.has('--detach') ? null : fromServer(git, word)) ?? fatal(`invalid reference: ${word}`)
    const kind = repo.tags[word] ? 'tag' : repo.tracking[word] ? 'remote branch' : 'commit'
    const refusal = fatal(`a branch is expected, got ${kind} '${word}'`)
    return { ...refusal, err: refusal.err + hint('If you want to detach HEAD at the commit, try again with the --detach option.') }
  },
}

const needsMerge = (repo: Repo): Step => ({ err: `${conflictsOf(repo).map((path) => `${path}: needs merge\n`).join('')}error: you need to resolve your current index first\n`, code: 1 })

export const checkout: Sub = {
  manual: {
    about: 'и переходит на ветку, и возвращает файлы: старая команда, теперь её поделили на switch и restore',
    flags: { '-b': 'завести новую ветку и сразу перейти', '-B': 'то же, даже если такая уже есть', '--detach': 'встать прямо на коммит, без ветки', '-f': 'выбросить незакоммиченные правки', '--ours': 'в споре взять нашу версию файла', '--theirs': 'в споре взять чужую версию файла' },
    takes: ['-b', '-B'],
    args: ['ветка, коммит или файл после «--»'],
  },
  run: (git) => {
    const { repo, files, opts, paths } = git
    const name = opts.get('-b', '-B')
    if (name !== undefined) return conflictsOf(repo).length > 0 ? needsMerge(repo) : startBranch(git, name, opts.rest[0], opts.has('-B'), (word) => `'${word}' is not a commit and a branch '${name}' cannot be created from it`)
    const [first] = opts.rest
    const word = first === '-' ? previous(repo) : (first ?? null)
    const id = word === null ? null : resolve(repo, word)
    // Одно слово и это место в истории - переход; иначе речь о файлах.
    if (word !== null && paths === null && opts.rest.length === 1 && !opts.has('--ours', '--theirs')) {
      const spec = specsOf(git, [word])
      const known = Array.isArray(spec) && matching(spec[0]!, [...Object.keys(repo.index), ...conflictsOf(repo)]).length > 0
      if (id || !known) {
        if (conflictsOf(repo).length > 0 && !opts.has('-f')) return needsMerge(repo)
        const calm: Repo = repo.pending && repo.pending.kind !== 'rebase' ? { ...repo, pending: null } : repo
        const force = opts.has('-f')
        if (repo.branches[word] && !opts.has('--detach')) return goTo({ repo: calm, files }, { branch: word, id: repo.branches[word], name: word }, { force })
        if (id) return goTo({ repo: calm, files }, { id, name: word }, { force, advice: !opts.has('--detach') })
        return fromServer(git, word) ?? { err: `error: pathspec '${word}' did not match any file(s) known to git\n`, code: 1 }
      }
    }
    if (word === null && paths === null) return opts.has('-f') ? { repo: { ...repo, index: headFiles(repo) }, files: hardFiles(repo, files, headFiles(repo)) } : { out: carried(headFiles(repo), repo.index, files) + trackingText(repo, branchOf(repo) ?? '') }
    if (paths !== null && first !== undefined && !id) return fatal(`invalid reference: ${first}`)
    const words = [...opts.rest.slice(id ? 1 : 0), ...(paths ?? [])]
    const specs = specsOf(git, words)
    if (!Array.isArray(specs)) return specs
    if (words.length === 0) return ambiguous(first ?? '')
    const step = putBack(git, { words, specs, from: id ? filesAt(repo, id) : null, folder: true, index: id !== null, side: opts.has('--ours') ? 'ours' : opts.has('--theirs') ? 'theirs' : undefined, keep: true })
    const count = step.count ?? 0
    // Со знаком «--» git возвращает файлы молча.
    return step.code || paths !== null ? step : { ...step, err: `Updated ${count} path${count === 1 ? '' : 's'} from ${id ? short(id) : 'the index'}\n` }
  },
}
