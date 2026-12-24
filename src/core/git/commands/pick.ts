import { advance, blocked, fatal, hint, isStep, nowOf, shownIn, signer, takeTree, unmerged, type Git, type Step, type Sub } from '../command'
import { ancestors, headFiles, headId, resolve, subjectOf, walk } from '../history'
import type { TreeMerge } from '../merge'
import { short } from '../objects'
import { fileChanges } from '../patch'
import { replay } from '../replay'
import { conflictsOf, statusText } from '../status'
import type { Files, Repo } from '../types'
import { commitIndex, offerReword, record, reportText, revertMessage } from './commit'
import { backOut } from './merge'

/** Взять один коммит отдельно: повторить его здесь (cherry-pick) или отменить новым коммитом (revert). */

type Kind = 'cherry-pick' | 'revert'

const same = (a: Files, b: Files) => fileChanges(a, b, false).length === 0

/** Индекс после спора: у неразобранных файлов в нём наша версия. */
export function heldIndex(index: Files, clashes: TreeMerge['clashes']): Files {
  const next = { ...index }
  for (const [path, { ours }] of Object.entries(clashes)) {
    if (ours === null) delete next[path]
    else next[path] = ours
  }
  return next
}

/** Идти по списку, пока не кончится или не начнётся спор. */
function follow(git: Git, kind: Kind, list: string[], start: { repo: Repo; files: Files; out: string; original: string }, mainline?: number): Step {
  const { ctx } = git
  const who = signer(git)
  if (isStep(who)) return who
  let { repo, files, out } = start
  const stop = (text: string): Step => ({ repo, files, out, err: `${text}fatal: ${kind} failed\n`, code: 128 })
  for (const [at, id] of list.entries()) {
    const commit = repo.commits[id]!
    if (commit.parents.length > 1 && mainline === undefined) return stop(`error: commit ${id} is a merge but no -m option was given.\n`)
    if (!same(headFiles(repo), repo.index)) return stop(`error: your local changes would be overwritten by ${kind}.\n${hint('commit your changes or stash them to proceed.')}`)
    const merged = replay(repo, id, kind === 'revert', mainline)
    const taken = takeTree(headFiles(repo), repo.index, files, merged.files)
    const reason = blocked(taken, 'merge')
    if (reason) return stop(reason)
    const conflicts = Object.keys(merged.clashes)
    const left = list.slice(at + 1)
    const pending = { kind, commit: id, conflicts, ...(list.length > 1 || left.length > 0 ? { left } : {}), original: start.original }
    if (conflicts.length > 0) {
      const name = kind === 'revert' ? 'git revert' : 'git cherry-pick'
      return {
        repo: { ...repo, pending, clashes: merged.clashes, index: heldIndex(taken.index, merged.clashes) },
        files: taken.files,
        err: `${out}${merged.log}error: could not ${kind === 'revert' ? 'revert' : 'apply'} ${short(id)}... ${subjectOf(commit.message)}\n${hint(`After resolving the conflicts, mark them with\n"git add/rm <pathspec>", then run\n"${name} --continue".\nYou can instead skip this commit with "${name} --skip".\nTo abort and get back to the state before "${name}",\nrun "${name} --abort".`)}`,
        code: 1,
      }
    }
    if (same(merged.files, headFiles(repo))) {
      const next = { ...repo, pending }
      const advice = "The previous cherry-pick is now empty, possibly due to conflict resolution.\nIf you wish to commit it anyway, use:\n\n    git commit --allow-empty\n\nOtherwise, please use 'git cherry-pick --skip'\n"
      return { repo: next, files, out: out + merged.log + statusText(next, files, { shown: shownIn(git), tty: ctx.tty }) + (kind === 'cherry-pick' ? advice : ''), code: 1 }
    }
    const message = kind === 'revert' ? revertMessage(repo, id) : commit.message
    const done = record({ ...repo, index: taken.index }, who.who, nowOf(ctx), { files: merged.files, message, parents: [headId(repo)], action: kind, ...(kind === 'cherry-pick' && { from: commit }) })
    repo = done.repo
    files = taken.files
    out += merged.log + reportText(repo, done.commit, { date: true })
  }
  return { repo, files, out, code: 0 }
}

/** --continue, --skip, --abort: чем кончить остановленное дело. */
function resume(git: Git, kind: Kind): Step | null {
  const { repo, files, opts } = git
  const way = (['--continue', '--skip', '--abort'] as const).find((flag) => opts.has(flag))
  if (!way) return null
  const { pending } = repo
  if (pending?.kind !== kind) return { err: `error: no cherry-pick or revert in progress\nfatal: ${kind} failed\n`, code: 128 }
  const original = pending.original ?? headId(repo)!
  if (way === '--continue' && conflictsOf(repo).length > 0) return unmerged('Committing')
  if (way === '--abort') {
    const back = backOut(repo, files)
    // Часть списка уже успела записаться: ветка возвращается туда, где была до начала.
    const target = back.repo.commits[original]!.files
    const taken = takeTree(headFiles(back.repo), back.repo.index, back.files, target)
    return { repo: { ...advance(back.repo, original, `reset: moving to ${original}`), index: target }, files: taken.files }
  }
  let state: { repo: Repo; files: Files; out: string } = { repo, files, out: '' }
  if (way === '--skip') state = { ...backOut(repo, files), out: '' }
  else if (pending.commit) {
    if (same(headFiles(repo), repo.index)) return { out: statusText(repo, files, { shown: shownIn(git) }) + "The previous cherry-pick is now empty, possibly due to conflict resolution.\nIf you wish to commit it anyway, use:\n\n    git commit --allow-empty\n\nOtherwise, please use 'git cherry-pick --skip'\n", code: 1 }
    const step = commitIndex(git, kind === 'revert' ? revertMessage(repo, pending.commit) : repo.commits[pending.commit]!.message)
    if (!step.repo) return step
    state = { repo: step.repo, files, out: step.out ?? '' }
  }
  const left = pending.left ?? []
  const calm = { ...state, repo: { ...state.repo, pending: null } }
  return left.length > 0 ? follow(git, kind, left, { ...calm, original }) : { ...calm, code: 0 }
}

/** Коммиты из слов: по одному или отрезком main..sale, старые впереди. */
function wanted(repo: Repo, words: string[], oldFirst: boolean): string[] | Step {
  const ids: string[] = []
  for (const word of words) {
    const [, from, to] = /^(.*?)\.\.(.*)$/.exec(word) ?? []
    if (from !== undefined && to !== undefined) {
      const [a, b] = [resolve(repo, from || 'HEAD'), resolve(repo, to || 'HEAD')]
      if (!a || !b) return fatal(`bad revision '${word}'`)
      const list = walk(repo.commits, [b], ancestors(repo.commits, [a])).map(({ id }) => id)
      ids.push(...(oldFirst ? list.reverse() : list))
      continue
    }
    const id = resolve(repo, word)
    if (!id) return fatal(`bad revision '${word}'`)
    ids.push(id)
  }
  return ids
}

const run = (kind: Kind) => (git: Git): Step => {
  const { repo, files, opts } = git
  const resumed = resume(git, kind)
  if (resumed) return resumed
  if (opts.rest.length === 0) return { err: `usage: git ${kind} [--edit] [-n] [-m <parent-number>] [-s] [-S[<keyid>]] <commit>...\n   or: git ${kind} (--continue | --skip | --abort | --quit)\n`, code: 129 }
  if (conflictsOf(repo).length > 0) return { err: `error: ${kind === 'revert' ? 'Reverting' : 'Cherry-picking'} is not possible because you have unmerged files.\n${hint("Fix them up in the work tree, and then use 'git add/rm <file>'\nas appropriate to mark resolution and make a commit.")}fatal: ${kind} failed\n`, code: 128 }
  const here = headId(repo)
  if (!here) return fatal("your current branch 'main' does not have any commits yet")
  const ids = wanted(repo, opts.rest, kind === 'cherry-pick')
  if (!Array.isArray(ids)) return ids
  const mainline = opts.get('-m')
  const step = follow(git, kind, ids, { repo, files, out: '', original: here }, mainline === undefined ? undefined : Number(mainline))
  // У revert подпись предлагают поправить, у cherry-pick берут готовую.
  return kind === 'revert' && !opts.has('--no-edit') && ids.length === 1 ? offerReword(git, step, repo) : step
}

const WAYS = (name: string) => ({ '--continue': 'спор разобран: записать и идти дальше', '--skip': 'этот коммит пропустить', '--abort': `бросить ${name} и вернуть как было`, '-m': 'у слияния: какую сторону считать прошлым, обычно 1' })

export const cherryPick: Sub = {
  manual: { about: 'повторяет чужой коммит на твоей ветке', flags: WAYS('cherry-pick'), takes: ['-m'], args: ['какой коммит'] },
  run: run('cherry-pick'),
}

export const revert: Sub = {
  manual: { about: 'отменяет коммит новым коммитом: история остаётся целой', flags: { '--no-edit': 'взять готовую подпись, редактор не открывать', ...WAYS('revert') }, takes: ['-m'], args: ['какой коммит отменить'] },
  run: run('revert'),
}
