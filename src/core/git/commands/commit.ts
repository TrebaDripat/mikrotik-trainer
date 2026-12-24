import type { EditFile } from '@/shared/bench/types'
import { advance, failed, fatal, gitDate, isStep, notHere, nowOf, settled, signer, specsOf, unmerged, type Git, type Step, type Sub } from '../command'
import { GUESSED_YOU } from '../config'
import { branchOf, filesAt, headFiles, headId, subjectOf } from '../history'
import { seal, short } from '../objects'
import { countText, fileChanges, newsText } from '../patch'
import { matching } from '../paths'
import { conflictsOf, statusText } from '../status'
import type { Commit, Files, Repo } from '../types'

/** Подпись без хвостовых пробелов и лишних пустых строк, как её сохраняет git. */
export const clean = (text: string) => text.split('\n').map((line) => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '')

export const revertMessage = (repo: Repo, id: string): string => {
  const { message, parents } = repo.commits[id]!
  const subject = subjectOf(message)
  // Отмену отмены git с версии 2.43 называет Reapply.
  const title = /^Revert "(?!Revert ")/.test(subject) ? subject.replace(/^Revert "/, 'Reapply "') : `Revert "${subject}"`
  return `${title}\n\nThis reverts commit ${id}${parents.length > 1 ? `, reversing\nchanges made to ${parents[0]}` : ''}.`
}

interface Draft {
  files: Files
  message: string
  parents: (string | null)[]
  /** Чей это был коммит: автор и его время остаются, меняется только кто записал. */
  from?: Commit
  /** Строка в reflog без темы: «commit», «rebase (pick)». */
  action: string
}

/** Записать коммит и сдвинуть на него ветку. */
export function record(repo: Repo, who: string, now: number, { files, message, parents, from, action }: Draft): { repo: Repo; commit: Commit } {
  const commit = seal({ parents: parents.filter((id) => id !== null), files, message, ...(from ? { author: from.author, at: from.at, committer: who, committedAt: now } : { author: who, at: now }) })
  return { commit, repo: advance({ ...repo, commits: { ...repo.commits, [commit.id]: commit } }, commit.id, `${action}: ${subjectOf(message)}`) }
}

/** Ответ после коммита: [main 280cdc7] тема и что поменялось. */
export function reportText(repo: Repo, commit: Commit, { date = false, guessed }: { date?: boolean; guessed?: string } = {}): string {
  const changes = commit.parents.length > 1 ? [] : fileChanges(filesAt(repo, commit.parents[0]), commit.files)
  const author = commit.committer && commit.committer !== commit.author ? ` Author: ${commit.author}\n` : ''
  return `[${branchOf(repo) ?? 'detached HEAD'}${commit.parents.length === 0 ? ' (root-commit)' : ''} ${short(commit.id)}] ${subjectOf(commit.message)}\n${author}${date ? ` Date: ${gitDate(commit.at)}\n` : ''}${guessed ? GUESSED_YOU(guessed) : ''}${changes.length > 0 ? countText(changes) + newsText(changes) : ''}`
}

/** Подпись, которая уже готова: её оставило слияние, cherry-pick, revert или rebase. */
function readyMessage(repo: Repo): string | null {
  const { pending, commits } = repo
  if (pending?.kind === 'merge') return pending.message
  if (pending?.kind === 'cherry-pick' && pending.commit) return commits[pending.commit]!.message
  if (pending?.kind === 'revert' && pending.commit) return revertMessage(repo, pending.commit)
  return pending?.kind === 'rebase' && pending.current ? commits[pending.current]!.message : null
}

/** Дело доведено до коммита: что от него осталось. */
function concluded({ pending }: Repo): Repo['pending'] {
  if (pending?.kind === 'rebase') return { ...pending, current: null, conflicts: [] }
  if ((pending?.kind === 'cherry-pick' || pending?.kind === 'revert') && pending.left?.length) return { ...pending, commit: '', conflicts: [] }
  return null
}

/** Коммит из индекса с готовой подписью. amend - вместо последнего. */
export function commitIndex(git: Pick<Git, 'ctx' | 'repo'>, message: string, amend = false, ownAuthor = false): Step {
  const { ctx, repo } = git
  const who = signer(git)
  if (isStep(who)) return who
  const { pending } = repo
  const here = headId(repo)
  const old = amend ? repo.commits[here!]! : undefined
  const picked = (pending?.kind === 'cherry-pick' && pending.commit) || (pending?.kind === 'rebase' && pending.current) || null
  const from = ownAuthor ? undefined : (old ?? (picked ? repo.commits[picked] : undefined))
  const action = amend ? 'commit (amend)' : !here ? 'commit (initial)' : pending?.kind === 'merge' ? 'commit (merge)' : pending?.kind === 'cherry-pick' ? 'commit (cherry-pick)' : pending?.kind === 'rebase' ? 'rebase (continue)' : 'commit'
  const parents = old ? old.parents : [here, ...(pending?.kind === 'merge' ? [pending.theirs] : [])]
  const done = record({ ...repo, pending: concluded(repo) }, who.who, nowOf(ctx), { files: repo.index, message, parents, from, action })
  return { repo: done.repo, out: reportText(done.repo, done.commit, { date: from !== undefined && pending?.kind !== 'rebase', guessed: who.auto ? who.who : undefined }), code: 0 }
}

const RULES = "# Please enter the commit message for your changes. Lines starting\n# with '#' will be ignored, and an empty message aborts the commit.\n#\n"

/** Что git пишет в файл с подписью под чертой: всё это начинается с решётки и в коммит не попадёт. */
function commentary(repo: Repo, files: Files): string {
  const status = statusText(repo, files, { hints: false, commit: true })
  return RULES + status.replace(/^(.*)\n/gm, (_, line: string) => `#${line && !line.startsWith('\t') ? ' ' : ''}${line}\n`)
}

export const MESSAGE_FILE = 'COMMIT_EDITMSG'
export const openEditor = (root: string, body: string, file = MESSAGE_FILE): EditFile => ({ path: `${root}/.git/${file}`, text: body, fresh: false })

/**
 * Коммит уже записан с готовой подписью, а редактор открыт, чтобы её можно было поменять.
 * Настоящий git сначала ждёт редактор. Итог тот же: закрыли без правок - осталась готовая.
 */
export function offerReword({ ctx, root, files }: Pick<Git, 'ctx' | 'root' | 'files'>, step: Step, before: Repo, note?: string): Step {
  const id = step.repo && headId(step.repo)
  if (!id || step.code || !ctx.tty) return step
  return { ...step, repo: { ...step.repo!, editing: { kind: 'reword', commit: id } }, edit: openEditor(root, `${step.repo!.commits[id]!.message}\n${note ?? `\n${commentary(before, files)}`}`, note ? 'MERGE_MSG' : MESSAGE_FILE) }
}

/** Файл с подписью сохранили: дописать коммит или поменять подпись у готового. */
export function finishMessage(git: Git, text: string): Step {
  const { editing, ...repo } = git.repo
  const message = clean(text.split('\n').filter((line) => !line.startsWith('#')).join('\n'))
  if (editing?.kind === 'commit') return message ? commitIndex({ ctx: git.ctx, repo: { ...repo, index: editing.index } }, message) : { repo, err: 'Aborting commit due to empty commit message.\n', code: 1 }
  const old = editing && headId(repo) === editing.commit ? repo.commits[editing.commit] : undefined
  if (!old || message === old.message) return { repo }
  if (!message) return { repo, err: 'тренажёр: с пустой подписью настоящий git не записал бы коммит. Здесь осталась готовая\n', code: 1 }
  const { id: _, ...rest } = old
  const commit = seal({ ...rest, message })
  // Записанного на миг коммита с готовой подписью в настоящем git не было бы: убираем и его след.
  const { [old.id]: __, ...commits } = repo.commits
  const [last, ...earlier] = repo.reflog
  const note = last && /^(merge|pull)\b/.test(last.text) ? last.text : `${last?.text.split(':')[0] ?? 'commit'}: ${subjectOf(message)}`
  const next = advance({ ...repo, commits: { ...commits, [commit.id]: commit }, reflog: earlier }, commit.id, note)
  return { repo: next, out: reportText(next, commit) }
}

const same = (a: Files, b: Files) => fileChanges(a, b, false).length === 0

/** git commit файл: в коммит идут только названные файлы, остальной индекс ждёт дальше. */
function commitFiles(git: Git): Step {
  const { ctx, repo, files, opts, paths } = git
  const words = [...opts.rest, ...(paths ?? [])]
  const specs = specsOf(git, words)
  if (!Array.isArray(specs)) return specs
  if (repo.pending?.kind === 'merge') return fatal('cannot do a partial commit during a merge.')
  if (!opts.has('-m')) return notHere('коммит отдельных файлов здесь работает только вместе с -m')
  const known = Object.keys({ ...headFiles(repo), ...repo.index })
  const lost = words[specs.findIndex((spec) => matching(spec, known).length === 0)]
  if (lost !== undefined) return failed(`pathspec '${lost}' did not match any file(s) known to git`)
  const chosen = specs.flatMap((spec) => matching(spec, known))
  const fresh = (all: Files) => ({ ...Object.fromEntries(Object.entries(all).filter(([path]) => !chosen.includes(path))), ...Object.fromEntries(chosen.flatMap((path) => (files[path] === undefined ? [] : [[path, files[path]]]))) })
  const index = fresh(headFiles(repo))
  if (same(index, headFiles(repo))) return { out: statusText(repo, files, { commit: true, tty: ctx.tty }), code: 1 }
  const step = commitIndex({ ctx, repo: { ...repo, index } }, clean(opts.all('-m').join('\n\n')))
  return step.repo ? { ...step, repo: { ...step.repo, index: fresh(repo.index) } } : step
}

export const commit: Sub = {
  manual: {
    about: 'сохраняет индекс как новый снимок с подписью',
    flags: { '-m': 'подпись: что и зачем поменял', '-a': 'сначала добавить все правки в знакомых файлах', '--amend': 'переделать последний коммит, а не делать новый', '--no-edit': 'подпись оставить готовую, редактор не открывать', '--allow-empty': 'сохранить, даже если ничего не поменялось', '--reset-author': 'вместе с --amend: автором станешь ты', '--dry-run': 'только показать, что вошло бы' },
    takes: ['-m'],
    args: ['какой файл сохранить, минуя индекс'],
  },
  run: (git) => {
    const { ctx, root, repo, files, opts, paths } = git
    const amend = opts.has('--amend')
    let next = repo
    if (opts.has('-a')) next = { ...settled(repo), index: Object.fromEntries(Object.keys({ ...repo.index, ...repo.clashes }).flatMap((path) => (files[path] === undefined ? [] : [[path, files[path]]]))) }
    else if (conflictsOf(repo).length > 0) return { ...unmerged('Committing'), err: `${conflictsOf(repo).map((path) => `U\t${path}\n`).join('')}${unmerged('Committing').err}` }
    if (opts.rest.length > 0 || paths) return commitFiles(git)
    const who = signer(git)
    if (isStep(who)) return who
    const here = headId(next)
    if (amend && !here) return fatal('You have nothing to amend.')
    if (amend && (repo.pending?.kind === 'merge' || repo.pending?.kind === 'cherry-pick')) return fatal(`You are in the middle of a ${repo.pending.kind} -- cannot amend.`)
    const old = amend ? next.commits[here!]! : null
    const joins = next.pending?.kind === 'merge' || (old?.parents.length ?? 0) > 1
    if (opts.has('--dry-run')) return { out: statusText(next, files, { commit: true, tty: ctx.tty }), code: same(headFiles(next), next.index) ? 1 : 0 }
    if (!joins && !opts.has('--allow-empty') && same(old ? filesAt(next, old.parents[0]) : headFiles(next), next.index)) {
      if (!old) return { out: statusText(next, files, { commit: true, tty: ctx.tty }), code: 1 }
      return { out: `On branch ${branchOf(next) ?? ''}\nNo changes\n`, err: 'You asked to amend the most recent commit, but doing so would make\nit empty. You can repeat your command with --allow-empty, or you can\nremove the commit entirely with "git reset HEAD^".\n', code: 1 }
    }
    const given = opts.all('-m')
    const ready = given.length > 0 ? clean(given.join('\n\n')) : (old?.message ?? readyMessage(next))
    if (ready === '' || (ready === null && opts.has('--no-edit'))) return { err: 'Aborting commit due to empty commit message.\n', code: 1 }
    if (ready === null) return { repo: { ...repo, editing: { kind: 'commit', index: next.index } }, edit: openEditor(root, `\n${commentary(next, files)}`) }
    const step = commitIndex({ ctx, repo: next }, ready, amend, opts.has('--reset-author'))
    if (given.length > 0 || opts.has('--no-edit')) return step
    // Для --amend прошлым считается коммит перед последним: в новый войдёт всё, что было в старом.
    const parent = old?.parents[0]
    return offerReword(git, step, old && parent ? { ...next, ...('branch' in next.head ? { branches: { ...next.branches, [next.head.branch]: parent } } : { head: { commit: parent } }) } : next)
  },
}
