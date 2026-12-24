import { green, red } from '@/shared/bench/ansi'
import { aheadBehind, branchOf, headFiles, headId, subjectOf } from './history'
import { ignorer } from './ignore'
import { short } from './objects'
import { fileChanges } from './patch'
import { quoted } from './paths'
import { rebaseDone } from './replay'
import type { Clash, Files, Repo } from './types'

export interface Entry {
  path: string
  kind: 'new' | 'modified' | 'deleted'
}
export interface Status {
  /** Индекс против последнего коммита: это войдёт в следующий. */
  staged: Entry[]
  /** Папка против индекса. Новых файлов здесь нет, они в untracked. */
  unstaged: Entry[]
  untracked: string[]
  conflicted: string[]
  ignored: string[]
}

export const conflictsOf = (repo: Repo): string[] => [...new Set([...(repo.pending?.conflicts ?? []), ...Object.keys(repo.clashes ?? {})])].sort()

const differ = (before: Files, after: Files, skip: Set<string>): Entry[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((path) => before[path] !== after[path] && !skip.has(path))
    .sort()
    .map((path) => ({ path, kind: before[path] === undefined ? 'new' : after[path] === undefined ? 'deleted' : 'modified' }))

export function statusOf(repo: Repo, files: Files): Status {
  const conflicted = conflictsOf(repo)
  const clash = new Set(conflicted)
  const hidden = ignorer(files)
  const loose = Object.keys(files).filter((path) => repo.index[path] === undefined && !clash.has(path)).sort()
  const known = Object.fromEntries(Object.entries(files).filter(([path]) => repo.index[path] !== undefined))
  return { staged: differ(headFiles(repo), repo.index, clash), unstaged: differ(repo.index, known, clash), untracked: loose.filter((path) => !hidden(path)), conflicted, ignored: loose.filter(hidden) }
}

/** Незнакомую папку git показывает одной строкой, пока в ней нет ни одного знакомого файла. */
export function folded(paths: string[], known: string[]): string[] {
  return [
    ...new Set(
      paths.map((path) => {
        for (let cut = path.indexOf('/'); cut >= 0; cut = path.indexOf('/', cut + 1)) if (!known.some((file) => file.startsWith(path.slice(0, cut + 1)))) return path.slice(0, cut + 1)
        return path
      }),
    ),
  ]
}

const many = (count: number) => `${count} commit${count === 1 ? '' : 's'}`

/** Своя ветка против того, что известно о её паре на сервере. В сеть git за этим не ходит. */
export function trackingText(repo: Repo, branch: string, advice = true): string {
  const pair = repo.upstream[branch]
  const mine = repo.branches[branch]
  if (!pair || !mine) return ''
  const theirs = repo.tracking[pair]
  if (!theirs) return `Your branch is based on '${pair}', but the upstream is gone.\n  (use "git branch --unset-upstream" to fixup)\n`
  const [ahead, behind] = aheadBehind(repo.commits, mine, theirs)
  if (ahead === 0 && behind === 0) return `Your branch is up to date with '${pair}'.\n`
  if (behind === 0) return `Your branch is ahead of '${pair}' by ${many(ahead)}.\n  (use "git push" to publish your local commits)\n`
  if (ahead === 0) return `Your branch is behind '${pair}' by ${many(behind)}, and can be fast-forwarded.\n  (use "git pull" to update your local branch)\n`
  return `Your branch and '${pair}' have diverged,\nand have ${ahead} and ${behind} different commits each, respectively.\n${advice ? '  (use "git pull" if you want to integrate the remote branch with yours)\n' : ''}`
}

/** Где стоит HEAD без ветки: «at», пока не сдвинулся, и «from», когда поверх уже есть коммиты. */
export function detachedText(repo: Repo): string {
  const entry = repo.reflog.find(({ text }) => text.startsWith('checkout: moving from '))
  if (!entry) return 'Not currently on any branch.'
  const target = entry.text.split(' ').at(-1)!
  const name = target in repo.tags || target in repo.tracking ? target : short(entry.commit)
  return `HEAD detached ${entry.commit === headId(repo) ? 'at' : 'from'} ${name}`
}

/** Чем кончился спор за файл: слова для status и буквы для status -s. */
function clashKind(clash: Clash | undefined): { word: string; code: string } {
  if (!clash || (clash.base !== null && clash.ours !== null && clash.theirs !== null)) return { word: 'both modified', code: 'UU' }
  if (clash.base === null) return clash.ours === null ? { word: 'added by them', code: 'UA' } : clash.theirs === null ? { word: 'added by us', code: 'AU' } : { word: 'both added', code: 'AA' }
  return clash.ours === null ? { word: 'deleted by us', code: 'DU' } : { word: 'deleted by them', code: 'UD' }
}

export interface StatusView {
  /** Как назвать файл: от текущей папки. */
  shown?: (path: string) => string
  tty?: boolean
  /** Подсказки «(use "git add"…)». В тексте для редактора их нет. */
  hints?: boolean
  /** Печатает git commit: у него чуть другие слова. */
  commit?: boolean
}

/** «You are currently…»: какое дело не закончено и как его закончить или бросить. */
function pendingLines(repo: Repo, open: boolean, hints: boolean): string[] {
  const { pending, bisect } = repo
  const lines: string[] = []
  const say = (text: string, ...tips: string[]) => lines.push(text, ...(hints ? tips.map((tip) => `  (${tip})`) : []), '')
  if (pending?.kind === 'merge') {
    if (open) say('You have unmerged paths.', 'fix conflicts and run "git commit"', 'use "git merge --abort" to abort the merge')
    else say('All conflicts fixed but you are still merging.', 'use "git commit" to conclude merge')
  } else if (pending?.kind === 'rebase') {
    const pick = (id: string) => `   pick ${short(id)} ${subjectOf(repo.commits[id]!.message)}`
    const done = rebaseDone(repo)
    const { left } = pending
    lines.push(`Last command${done.length === 1 ? '' : 's'} done (${done.length} command${done.length === 1 ? '' : 's'} done):`, ...done.slice(-2).map(pick))
    if (done.length > 2) lines.push('  (see more in file .git/rebase-merge/done)')
    if (left.length === 0) lines.push('No commands remaining.')
    else lines.push(`Next command${left.length === 1 ? '' : 's'} to do (${left.length} remaining command${left.length === 1 ? '' : 's'}):`, ...left.slice(0, 2).map(pick), '  (use "git rebase --edit-todo" to view and edit)')
    const place = pending.branch ? `You are currently rebasing branch '${pending.branch}' on '${short(pending.onto)}'.` : 'You are currently rebasing.'
    if (open) say(place, 'fix conflicts and then run "git rebase --continue"', 'use "git rebase --skip" to skip this patch', 'use "git rebase --abort" to check out the original branch')
    else say(place, 'all conflicts fixed: run "git rebase --continue"')
  } else if (pending) {
    const { kind, commit } = pending
    say(
      `You are currently ${kind === 'revert' ? 'reverting' : 'cherry-picking'} commit ${short(commit)}.`,
      open ? `fix conflicts and run "git ${kind} --continue"` : `all conflicts fixed: run "git ${kind} --continue"`,
      `use "git ${kind} --skip" to skip this patch`,
      `use "git ${kind} --abort" to cancel the ${kind === 'revert' ? 'revert' : 'cherry-pick'} operation`,
    )
  }
  if (bisect) say(`You are currently bisecting${'branch' in bisect.start ? `, started from branch '${bisect.start.branch}'` : ''}.`, 'use "git bisect reset" to get back to the original branch')
  return lines
}

export function statusText(repo: Repo, files: Files, { shown = (path) => path, tty = false, hints = true, commit = false }: StatusView = {}): string {
  const { staged, unstaged, untracked, conflicted } = statusOf(repo, files)
  const branch = branchOf(repo)
  const fresh = headId(repo) === null
  const { pending } = repo
  const lines = [branch !== null ? `On branch ${branch}` : pending?.kind === 'rebase' ? `interactive rebase in progress; onto ${short(pending.onto)}` : detachedText(repo)]
  const pair = branch === null ? '' : trackingText(repo, branch, !commit)
  if (pair) lines.push(...pair.split('\n'))
  lines.push(...pendingLines(repo, conflicted.length > 0, hints))
  if (fresh) lines.push('', commit ? 'Initial commit' : 'No commits yet', '')

  const name = (path: string) => quoted(shown(path))
  const section = (title: string, tips: (string | false)[], items: string[], color: (text: string) => string) => {
    if (items.length > 0) lines.push(title, ...tips.filter((tip) => tip !== false).map((tip) => `  (${tip})`), ...items.map((item) => `\t${tty ? color(item) : item}`), '')
  }
  const WORDS = { new: 'new file:   ', modified: 'modified:   ', deleted: 'deleted:    ' }
  const unstage = hints && (fresh ? 'use "git rm --cached <file>..." to unstage' : 'use "git restore --staged <file>..." to unstage')
  // Посреди слияния и cherry-pick git не подсказывает, как убрать файл из индекса.
  const midway = pending?.kind === 'merge' || pending?.kind === 'cherry-pick'
  const clash = new Set(conflicted)
  const without = (all: Files) => Object.fromEntries(Object.entries(all).filter(([path]) => !clash.has(path)))
  const moves = staged.length > 0 ? fileChanges(without(headFiles(repo)), without(repo.index)) : []
  section(
    'Changes to be committed:',
    [!midway && unstage],
    moves.map(({ path, from, before, after }) => (from ? `renamed:    ${name(from)} -> ${name(path)}` : `${WORDS[before === null ? 'new' : after === null ? 'deleted' : 'modified']}${name(path)}`)),
    green,
  )
  const kinds = conflicted.map((path) => clashKind(repo.clashes?.[path]))
  const removed = kinds.some(({ word }) => word.startsWith('deleted'))
  section('Unmerged paths:', [!midway && unstage, hints && (removed ? 'use "git add/rm <file>..." as appropriate to mark resolution' : 'use "git add <file>..." to mark resolution')], conflicted.map((path, at) => `${`${kinds[at]!.word}:`.padEnd(17)}${name(path)}`), red)
  section(
    'Changes not staged for commit:',
    [hints && `use "git add${unstaged.some(({ kind }) => kind === 'deleted') ? '/rm' : ''} <file>..." to update what will be committed`, hints && 'use "git restore <file>..." to discard changes in working directory'],
    unstaged.map(({ path, kind }) => WORDS[kind] + name(path)),
    red,
  )
  section('Untracked files:', [hints && 'use "git add <file>..." to include in what will be committed'], folded(untracked, [...Object.keys(repo.index), ...conflicted]).map(name), red)

  if (staged.length === 0 && !(pending?.kind === 'merge' && conflicted.length === 0)) {
    const dirty = unstaged.length > 0 || conflicted.length > 0
    if (dirty) lines.push(`no changes added to commit${hints ? ' (use "git add" and/or "git commit -a")' : ''}`)
    else if (untracked.length > 0) lines.push(`nothing added to commit but untracked files present${hints ? ' (use "git add" to track)' : ''}`)
    else if (fresh) lines.push(`nothing to commit${hints ? ' (create/copy files and use "git add" to track)' : ''}`)
    else lines.push('nothing to commit, working tree clean')
  }
  return lines.map((line) => `${line}\n`).join('')
}

/** git status -s: две буквы и имя. Первая - индекс, вторая - папка. */
export function shortStatus(repo: Repo, files: Files, { shown = (path) => path, tty = false, branch = false, ignored = false }: StatusView & { branch?: boolean; ignored?: boolean } = {}): string {
  const status = statusOf(repo, files)
  const paint = (color: (text: string) => string, letter: string) => (tty && letter !== ' ' ? color(letter) : letter)
  const LETTERS = { new: 'A', modified: 'M', deleted: 'D' }
  const name = (path: string) => {
    const text = quoted(shown(path))
    return text.includes(' ') && !text.startsWith('"') ? `"${text}"` : text
  }
  const clash = new Set(status.conflicted)
  const rows = new Map<string, string>()
  const second = new Map(status.unstaged.map(({ path, kind }) => [path, LETTERS[kind]]))
  const kept = (all: Files) => Object.fromEntries(Object.entries(all).filter(([path]) => !clash.has(path)))
  for (const { path, from, before, after } of fileChanges(kept(headFiles(repo)), kept(repo.index))) {
    rows.set(path, `${paint(green, from ? 'R' : before === null ? 'A' : after === null ? 'D' : 'M')}${paint(red, second.get(path) ?? ' ')} ${from ? `${name(from)} -> ` : ''}${name(path)}\n`)
    second.delete(path)
  }
  for (const [path, letter] of second) rows.set(path, ` ${paint(red, letter)} ${name(path)}\n`)
  for (const path of status.conflicted) rows.set(path, `${paint(red, clashKind(repo.clashes?.[path]).code)} ${name(path)}\n`)
  const known = [...Object.keys(repo.index), ...status.conflicted]
  const extra = (mark: string, paths: string[]) => folded(paths, known).map((path) => `${paint(red, mark)} ${name(path)}\n`)
  return `${branch ? `## ${branchLine(repo)}\n` : ''}${[...rows.keys()].sort().map((path) => rows.get(path)).join('')}${extra('??', status.untracked).join('')}${ignored ? extra('!!', status.ignored).join('') : ''}`
}

function branchLine(repo: Repo): string {
  const branch = branchOf(repo)
  if (branch === null) return 'HEAD (no branch)'
  if (headId(repo) === null) return `No commits yet on ${branch}`
  const pair = repo.upstream[branch]
  const counts = pair && repo.tracking[pair] ? aheadBehind(repo.commits, repo.branches[branch]!, repo.tracking[pair]) : null
  const words = counts ? [counts[0] && `ahead ${counts[0]}`, counts[1] && `behind ${counts[1]}`].filter(Boolean) : ['gone']
  return pair ? `${branch}...${pair}${words.length > 0 ? ` [${words.join(', ')}]` : ''}` : branch
}
