import { advance, blocked, fatal, isStep, nowOf, settled, signer, takeTree, unmerged, type Git, type Step, type Sub } from '../command'
import { ancestors, branchOf, filesAt, headFiles, headId, mergeBase, resolve } from '../history'
import { mergeTrees } from '../merge'
import { short } from '../objects'
import { fileChanges, newsText, statText } from '../patch'
import { conflictsOf } from '../status'
import type { Files, Repo } from '../types'
import { clean, commitIndex, offerReword, record } from './commit'
import { calmed } from './undo'

/** Слить другую ветку в эту. Этим же пользуется git pull. */

interface Join {
  id: string
  /** Как назвали вторую сторону: этим словом подписан спор в файле. */
  label: string
  /** Чем подписать коммит слияния. */
  message: string
  /** Слово для reflog: «merge sale» или «pull». */
  action: string
  noFf?: boolean
  ffOnly?: boolean
  /** Подпись дали сами или попросили не спрашивать: редактор не нужен. */
  quiet?: boolean
}

/** Merge branch 'sale' into fix: про main git не пишет, это и так главная. */
export const mergeTitle = (repo: Repo, what: string) => `Merge ${what}${['main', 'master', null].includes(branchOf(repo)) ? '' : ` into ${branchOf(repo)}`}`

const EDITOR_NOTE = `# Please enter a commit message to explain why this merge is necessary,
# especially if it merges an updated upstream into a topic branch.
#
# Lines starting with '#' will be ignored, and an empty message aborts
# the commit.
`

export function mergeInto(git: Pick<Git, 'ctx' | 'root' | 'repo' | 'files'>, { id, label, message, action, noFf, ffOnly, quiet }: Join): Step {
  const { ctx, repo, files } = git
  const here = headId(repo)
  const target = filesAt(repo, id)
  const changesText = (before: Files, after: Files) => {
    const changes = fileChanges(before, after)
    return statText(changes, ctx.tty) + newsText(changes)
  }
  if (here && ancestors(repo.commits, [here]).has(id)) return { out: 'Already up to date.\n' }
  if (!here || (!noFf && ancestors(repo.commits, [id]).has(here))) {
    // Своих коммитов нет: метку ветки просто двигают вперёд.
    const taken = takeTree(headFiles(repo), repo.index, files, target)
    const lead = here ? `Updating ${short(here)}..${short(id)}\n` : ''
    const reason = blocked(taken, 'merge')
    if (reason) return { err: lead + reason, code: 1 }
    return { repo: { ...advance({ ...repo, before: here ?? undefined }, id, `${action}: Fast-forward`), index: taken.index }, files: taken.files, out: here ? `${lead}Fast-forward\n${changesText(headFiles(repo), target)}` : '' }
  }
  if (ffOnly) return fatal('Not possible to fast-forward, aborting.')

  const staged = fileChanges(headFiles(repo), repo.index, false)
  if (staged.length > 0) return { err: `error: Your local changes to the following files would be overwritten by merge:\n  ${staged.map(({ path }) => path).join(' ')}\nMerge with strategy ort failed.\n`, code: 2 }
  const base = mergeBase(repo.commits, here, id)
  if (!base) return fatal('refusing to merge unrelated histories')
  const merged = mergeTrees(filesAt(repo, base), headFiles(repo), target, { ours: 'HEAD', theirs: label })
  const taken = takeTree(headFiles(repo), repo.index, files, merged.files)
  const reason = blocked(taken, 'merge')
  if (reason) return { err: `${reason}Merge with strategy ort failed.\n`, code: 2 }
  const conflicts = Object.keys(merged.clashes)
  if (conflicts.length > 0) {
    const index = { ...taken.index }
    for (const path of conflicts) {
      const { ours } = merged.clashes[path]!
      if (ours === null) delete index[path]
      else index[path] = ours
    }
    return {
      repo: { ...repo, before: here, index, clashes: merged.clashes, pending: { kind: 'merge', from: label, theirs: id, conflicts, message } },
      files: taken.files,
      out: `${merged.log}Automatic merge failed; fix conflicts and then commit the result.\n`,
      code: 1,
    }
  }
  const who = signer(git)
  if (isStep(who)) return who
  const done = record({ ...repo, before: here, index: merged.files }, who.who, nowOf(ctx), { files: merged.files, message, parents: [here, id], action })
  const [entry, ...older] = done.repo.reflog
  const step: Step = {
    repo: { ...done.repo, reflog: [{ ...entry!, text: `${action}: Merge made by the 'ort' strategy.` }, ...older] },
    files: taken.files,
    out: `${merged.log}Merge made by the 'ort' strategy.\n${changesText(headFiles(repo), merged.files)}`,
    code: 0,
  }
  return quiet ? step : offerReword(git, step, repo, EDITOR_NOTE)
}

/** Отступить: файлы, которых касалось слияние, вернуть, остальные правки не трогать. */
export function backOut(repo: Repo, files: Files): { repo: Repo; files: Files } {
  const head = headFiles(repo)
  const next = { ...files }
  for (const path of new Set([...conflictsOf(repo), ...Object.keys(repo.index), ...Object.keys(head)])) {
    if (repo.index[path] === head[path] && !conflictsOf(repo).includes(path)) continue
    if (head[path] === undefined) delete next[path]
    else next[path] = head[path]
  }
  return { repo: { ...calmed(repo), index: head }, files: next }
}

export const merge: Sub = {
  manual: {
    about: 'вливает другую ветку в ту, на которой стоишь',
    flags: { '--no-edit': 'взять готовую подпись, редактор не открывать', '-m': 'своя подпись для коммита слияния', '--no-ff': 'сделать коммит слияния, даже если можно просто сдвинуть метку', '--ff-only': 'только сдвинуть метку, иначе отказаться', '--abort': 'бросить слияние и вернуть как было', '--continue': 'закончить слияние, когда споры разобраны' },
    takes: ['-m'],
    args: ['какую ветку влить'],
  },
  run: (git) => {
    const { repo, files, opts } = git
    const merging = repo.pending?.kind === 'merge'
    if (opts.has('--abort')) return merging ? backOut(repo, files) : fatal('There is no merge to abort (MERGE_HEAD missing).')
    if (opts.has('--continue')) {
      if (repo.pending?.kind !== 'merge') return fatal('There is no merge in progress (MERGE_HEAD missing).')
      if (conflictsOf(repo).length > 0) return unmerged('Committing')
      return offerReword(git, commitIndex(git, repo.pending.message), repo)
    }
    if (conflictsOf(repo).length > 0) return unmerged('Merging')
    if (merging) return fatal('You have not concluded your merge (MERGE_HEAD exists).\nPlease, commit your changes before you merge.')
    if (repo.pending?.kind === 'cherry-pick') return fatal('You have not concluded your cherry-pick (CHERRY_PICK_HEAD exists).\nPlease, commit your changes before you merge.')
    if (opts.rest.length > 1) return { err: 'тренажёр: git merge здесь вливает по одной ветке за раз\n', code: 1 }
    const word = opts.rest[0] ?? repo.upstream[branchOf(repo) ?? '']
    if (!word) return fatal('No remote for the current branch.')
    const name = word === '-' ? (/moving from (\S+) to /.exec(repo.reflog.find(({ text }) => text.startsWith('checkout: ')) ?.text ?? '')?.[1] ?? word) : word
    const id = resolve(repo, name)
    if (!id) {
      const near = Object.keys(repo.tracking).filter((ref) => ref.endsWith(`/${name}`))
      return { err: `merge: ${name} - not something we can merge\n${near.length > 0 ? `\nDid you mean this?\n${near.map((ref) => `\t${ref}\n`).join('')}` : ''}`, code: 1 }
    }
    const what = repo.branches[name] ? `branch '${name}'` : repo.tracking[name] ? `remote-tracking branch '${name}'` : repo.tags[name] ? `tag '${name}'` : `commit '${name}'`
    const own = opts.get('-m')
    return mergeInto({ ...git, repo: settled(repo) }, { id, label: name, message: own === undefined ? mergeTitle(repo, what) : clean(own), action: `merge ${name}`, noFf: opts.has('--no-ff'), ffOnly: opts.has('--ff-only'), quiet: own !== undefined || opts.has('--no-edit') })
  },
}
