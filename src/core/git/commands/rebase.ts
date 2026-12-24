import { blocked, failed, fatal, hardFiles, hint, isStep, noted, nowOf, settled, signer, takeTree, type Git, type Step, type Sub } from '../command'
import { ancestors, branchOf, filesAt, headFiles, headId, resolve, subjectOf } from '../history'
import { short } from '../objects'
import { fileChanges } from '../patch'
import { rebaseList, replay } from '../replay'
import { conflictsOf, statusOf } from '../status'
import type { Repo } from '../types'
import { commitIndex, record } from './commit'
import { heldIndex } from './pick'
import { goTo } from './switch'

/** Перенести свои коммиты на новое основание: каждый повторяют заново, поэтому имена у них станут другими. */

type State = Pick<Git, 'repo' | 'files'>
type Moving = Extract<Repo['pending'], { kind: 'rebase' }>

const refOf = (branch: string) => (branch ? `refs/heads/${branch}` : 'detached HEAD')

/** Незакоммиченное мешает переносу. */
export function dirtyText({ repo, files }: State, what: string): string | null {
  const { staged, unstaged } = statusOf(repo, files)
  if (staged.length + unstaged.length === 0) return null
  const lines = [
    ...(unstaged.length > 0 ? [`cannot ${what}: You have unstaged changes.`] : []),
    ...(staged.length > 0 ? [unstaged.length > 0 ? 'additionally, your index contains uncommitted changes.' : `cannot ${what}: Your index contains uncommitted changes.`] : []),
    'Please commit or stash them.',
  ]
  return lines.map((line) => `error: ${line}\n`).join('')
}

/** Повторять коммиты по одному, пока не кончатся или не начнётся спор. */
function carry(git: Git, start: State & { said: string }, moving: Moving, action: string): Step {
  const who = signer(git)
  if (isStep(who)) return who
  let { repo, files, said } = start
  let left = moving.left
  while (left.length > 0) {
    const [id = '', ...rest] = left
    left = rest
    const commit = repo.commits[id]!
    const merged = replay(repo, id)
    const conflicts = Object.keys(merged.clashes)
    const taken = takeTree(headFiles(repo), repo.index, files, merged.files)
    const title = `${short(id)}... ${subjectOf(commit.message)}`
    const reason = blocked(taken, 'merge')
    if (reason) return { repo: { ...repo, pending: { ...moving, left: [id, ...left], current: null, conflicts: [] } }, files, err: `${said}${reason}error: could not apply ${title}\n`, code: 1 }
    if (conflicts.length > 0) {
      return {
        repo: { ...repo, clashes: merged.clashes, index: heldIndex(taken.index, merged.clashes), pending: { ...moving, left, current: id, conflicts } },
        files: taken.files,
        err: `${said}${merged.log}error: could not apply ${title}\n${hint('Resolve all conflicts manually, mark them as resolved with\n"git add/rm <conflicted_files>", then run "git rebase --continue".\nYou can instead skip this commit: run "git rebase --skip".\nTo abort and get back to the state before "git rebase", run "git rebase --abort".')}Could not apply ${title}\n`,
        code: 1,
      }
    }
    said += merged.log
    if (fileChanges(merged.files, headFiles(repo), false).length === 0 && fileChanges(filesAt(repo, commit.parents[0]), commit.files, false).length > 0) {
      said += `dropping ${id} ${subjectOf(commit.message)} -- patch contents already upstream\n`
      continue
    }
    files = taken.files
    // Коммит и так стоит на нужном месте: переделывать его незачем.
    if (commit.parents[0] === headId(repo)) repo = noted({ ...repo, head: { commit: id }, index: commit.files }, id, `${action} (pick): ${subjectOf(commit.message)}`)
    else repo = record({ ...repo, index: taken.index }, who.who, nowOf(git.ctx), { files: merged.files, message: commit.message, parents: [headId(repo)], from: commit, action: `${action} (pick)` }).repo
  }
  const here = headId(repo)!
  const { branch } = moving
  const done: Repo = { ...repo, pending: null, before: moving.original, ...(branch && { head: { branch }, branches: { ...repo.branches, [branch]: here } }) }
  return { repo: noted(done, here, `${action} (finish): returning to ${refOf(branch)}`), files, err: `${said}Successfully rebased and updated ${refOf(branch)}.\n`, code: 0 }
}

/** Начать перенос текущей ветки на коммит onto. name - как его назвали. */
export function rebaseOnto(git: Git, onto: string, name: string, action = 'rebase'): Step {
  const { repo, files } = git
  const here = headId(repo)
  if (!here) return fatal(`Could not resolve HEAD to a commit`)
  const branch = branchOf(repo) ?? ''
  if (ancestors(repo.commits, [here]).has(onto)) return { out: `Current branch ${branch || 'HEAD'} is up to date.\n` }
  const { todo, skipped } = rebaseList(repo.commits, here, onto)
  const said = skipped.length === 0 ? '' : `${skipped.map((id) => `warning: skipped previously applied commit ${short(id)}\n`).join('')}${hint('use --reapply-cherry-picks to include skipped commits\nDisable this message with "git config advice.skippedCherryPicks false"')}`
  const target = filesAt(repo, onto)
  const taken = takeTree(headFiles(repo), repo.index, files, target)
  const reason = blocked(taken, 'checkout')
  if (reason) return { err: `${said}${reason}error: could not detach HEAD\n`, code: 1 }
  const detached = noted({ ...repo, head: { commit: onto }, index: target }, onto, `${action} (start): checkout ${name}`)
  return carry(git, { repo: detached, files: taken.files, said }, { kind: 'rebase', branch, onto, original: here, left: todo, current: null, conflicts: [] }, action)
}

function resume(git: Git): Step | null {
  const { repo, files, opts } = git
  const way = (['--continue', '--skip', '--abort'] as const).find((flag) => opts.has(flag))
  if (!way) return null
  const { pending } = repo
  if (pending?.kind !== 'rebase') return fatal('No rebase in progress?')
  const reset = (id: string): State => ({ repo: { ...settled(repo), index: filesAt(repo, id) }, files: hardFiles(repo, files, filesAt(repo, id)) })
  if (way === '--abort') {
    const { original, branch } = pending
    const back = reset(original)
    return { files: back.files, repo: noted({ ...back.repo, pending: null, head: branch ? { branch } : { commit: original } }, original, `rebase (abort): returning to ${branch ? refOf(branch) : original}`) }
  }
  if (way === '--skip') return carry(git, { ...reset(headId(repo)!), said: '' }, { ...pending, current: null, conflicts: [] }, 'rebase')
  const open = conflictsOf(repo)
  if (open.length > 0 || statusOf(repo, files).unstaged.length > 0) return { out: `${open.map((path) => `${path}: needs merge\n`).join('')}You must edit all merge conflicts and then\nmark them as resolved using git add\n`, code: 1 }
  const ready = fileChanges(headFiles(repo), repo.index, false).length > 0
  if (!pending.current || !ready) return carry(git, { repo: settled(repo), files, said: '' }, { ...pending, current: null, conflicts: [] }, 'rebase')
  const step = commitIndex({ ctx: git.ctx, repo }, repo.commits[pending.current]!.message)
  if (!step.repo) return step
  const next = carry(git, { repo: step.repo, files, said: '' }, { ...pending, current: null, conflicts: [] }, 'rebase')
  return { ...next, err: `${step.out}${next.err ?? ''}` }
}

export const rebase: Sub = {
  manual: {
    about: 'переносит твои коммиты на свежий конец другой ветки',
    flags: { '--continue': 'спор разобран и добавлен в индекс: идти дальше', '--skip': 'этот коммит пропустить', '--abort': 'бросить перенос и вернуть ветку как была' },
    args: ['на какую ветку перенести'],
  },
  run: (git) => {
    const { repo, files, opts, ctx } = git
    const resumed = resume(git)
    if (resumed) return resumed
    if (repo.pending?.kind === 'rebase') return fatal('It seems that there is already a rebase-merge directory, and\nI wonder if you are in the middle of another rebase.  If that is the\ncase, please try\n\tgit rebase (--continue | --abort | --skip)\nIf that is not the case, please\n\trm -fr ".git/rebase-merge"\nand run me again.  I am stopping in case you still have something\nvaluable there.\n')
    if (repo.pending || conflictsOf(repo).length > 0) return failed('cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.')
    const [word, other] = opts.rest
    const branch = branchOf(repo)
    const name = word ?? repo.upstream[branch ?? '']
    if (!name) return { err: `There is no tracking information for the current branch.\nPlease specify which branch you want to rebase against.\nSee git-rebase(1) for details.\n\n    git rebase '<branch>'\n\nIf you wish to set tracking information for this branch you can do so with:\n\n    git branch --set-upstream-to=<remote>/<branch> ${branch ?? 'HEAD'}\n\n`, code: 1 }
    const onto = resolve(repo, name)
    if (!onto) return fatal(`invalid upstream '${name}'`)
    const dirty = dirtyText({ repo, files }, 'rebase')
    if (dirty) return { err: dirty, code: 1 }
    if (other === undefined) return rebaseOnto(git, onto, name)
    // git rebase main sale: сначала перейти на sale.
    const id = repo.branches[other]
    if (!id) return fatal(`no such branch/commit '${other}'`)
    const moved = goTo({ repo, files }, { branch: other, id, name: other })
    return moved.repo ? rebaseOnto({ ...git, ctx, repo: moved.repo, files: moved.files ?? files }, onto, name) : moved
  },
}
