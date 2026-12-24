import { fatal, hint, type Git, type Step, type Sub } from '../command'
import { ancestors, branchOf, headId, refsOf, resolve } from '../history'
import { short } from '../objects'
import type { Forge, Repo } from '../types'
import { defaultRemote, parcel, publicUrl, refLine, serverOf, sizeText } from './server'

/** Отдать свои коммиты на общий сервер. */

/** Одна ветка или метка, которую просят поменять на сервере. id === null - удалить. */
interface Job {
  id: string | null
  source: string
  target: string
  tag: boolean
}

const NOTE = "See the 'Note about fast-forwards' in 'git push --help' for details."
const HINTS = {
  'fetch first': `Updates were rejected because the remote contains work that you do not\nhave locally. This is usually caused by another repository pushing to\nthe same ref. If you want to integrate the remote changes, use\n'git pull' before pushing again.\n${NOTE}`,
  'non-fast-forward': `Updates were rejected because the tip of your current branch is behind\nits remote counterpart. If you want to integrate the remote changes,\nuse 'git pull' before pushing again.\n${NOTE}`,
  other: `Updates were rejected because a pushed branch tip is behind its remote\ncounterpart. If you want to integrate the remote changes, use 'git pull'\nbefore pushing again.\n${NOTE}`,
  'already exists': 'Updates were rejected because the tag already exists in the remote.',
}

/** Почему сервер не примет ветку как есть; null - примет. */
function refusal(repo: Repo, forge: Forge, name: string, { id, target, tag }: Job, force: boolean, lease: boolean): string | null {
  const old = (tag ? forge.tags : forge.branches)[target]
  if (!old || old === id) return null
  // С арендой затирать можно, только если на сервере то же, что ты видел в последний раз.
  if (lease && !tag && old !== repo.tracking[`${name}/${target}`]) return 'stale info'
  if (force || lease || id === null) return null
  if (tag) return 'already exists'
  if (!repo.commits[old]) return 'fetch first'
  return ancestors(repo.commits, [id]).has(old) ? null : 'non-fast-forward'
}

/** Что именно отдавать: слова после имени сервера или ветка, на которой стоишь. */
function jobsOf({ repo, opts }: Git, name: string): Job[] | Step {
  const branch = branchOf(repo)
  const words = opts.rest.slice(1)
  const remove = opts.has('--delete', '-d')
  const jobs: Job[] = opts.has('--tags') ? Object.entries(repo.tags).sort().map(([tag, id]) => ({ id, source: tag, target: tag, tag: true })) : []
  if (words.length === 0 && opts.has('--all')) return [...jobs, ...Object.entries(repo.branches).sort().map(([text, id]) => ({ id, source: text, target: text, tag: false }))]
  if (words.length === 0) {
    if (jobs.length > 0) return jobs
    if (remove) return fatal("--delete doesn't make sense without any refs")
    if (!branch) return fatal(`You are not currently on a branch.\nTo push the history leading to the current (detached HEAD)\nstate now, use\n\n    git push ${name} HEAD:<name-of-remote-branch>\n`)
    const pair = repo.upstream[branch]
    if (!pair && opts.rest.length === 0 && !opts.has('-u', '--set-upstream')) return fatal(`The current branch ${branch} has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream ${name} ${branch}\n\nTo have this happen automatically for branches without a tracking\nupstream, see 'push.autoSetupRemote' in 'git help config'.\n`)
    const there = pair?.slice(pair.indexOf('/') + 1)
    if (there && there !== branch && opts.rest.length === 0) return fatal(`The upstream branch of your current branch does not match\nthe name of your current branch.  To push to the upstream branch\non the remote, use\n\n    git push ${name} HEAD:${there}\n\nTo push to the branch of the same name on the remote, use\n\n    git push ${name} HEAD\n\nTo choose either option permanently, see push.default in 'git help config'.\n\nTo avoid automatically configuring an upstream branch when its name\nwon't match the local branch, see option 'simple' of branch.autoSetupMerge\nin 'git help config'.\n`)
    words.push(branch)
  }
  for (const word of words) {
    const [source = '', target] = word.replace(/^\+/, '').split(':')
    if (remove || source === '') {
      jobs.push({ id: null, source: '', target: target ?? source, tag: false })
      continue
    }
    const id = resolve(repo, source)
    const tag = repo.tags[source] !== undefined && repo.branches[source] === undefined
    if (!id || (!repo.branches[source] && !tag && source !== 'HEAD' && target === undefined)) return { err: `error: src refspec ${source} does not match any\n`, code: 1 }
    const own = source === 'HEAD' ? (branch ?? 'HEAD') : source
    jobs.push({ id, source: source === 'HEAD' && target === undefined ? own : source, target: target ?? own, tag })
  }
  return jobs
}

/** Строки, которые бегут, пока коммиты едут на сервер. */
function progress(repo: Repo, forge: Forge, ids: string[]): string {
  const known = ancestors(repo.commits, Object.values(forge.branches))
  const fresh = [...ancestors(repo.commits, ids)].filter((id) => !known.has(id) && !forge.commits[id])
  if (fresh.length === 0) return 'Total 0 (delta 0), reused 0 (delta 0), pack-reused 0\n'
  const { count, seen, packed, deltas, bytes } = parcel(repo.commits, fresh, known)
  return `Enumerating objects: ${seen}, done.\nCounting objects: 100% (${seen}/${seen}), done.\nDelta compression using up to 4 threads\nCompressing objects: 100% (${packed}/${packed}), done.\nWriting objects: 100% (${count}/${count}), ${sizeText(bytes)}, done.\nTotal ${count} (delta ${deltas}), reused 0 (delta 0), pack-reused 0\n${deltas > 0 ? `remote: Resolving deltas: 100% (${deltas}/${deltas}), completed with ${deltas} local object${deltas === 1 ? '' : 's'}.\n` : ''}`
}

export const push: Sub = {
  manual: {
    about: 'отдаёт твои коммиты на общий сервер',
    flags: { '-u': 'запомнить пару: дальше хватит просто git push', '--set-upstream': 'то же, что -u', '--force-with-lease': 'переписать ветку на сервере, но только если её никто не трогал', '--force': 'переписать ветку на сервере, даже если там чужая работа', '-f': 'то же, что --force', '--delete': 'удалить ветку на сервере', '-d': 'то же, что --delete', '--tags': 'отдать все метки', '--all': 'отдать все ветки' },
    args: ['на какой сервер', 'какую ветку'],
  },
  run: (git) => {
    const { repo, opts, ctx } = git
    if (!opts.rest[0] && Object.keys(repo.remotes ?? {}).length === 0) return fatal('No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>\n')
    const name = opts.rest[0] ?? defaultRemote(repo)
    const jobs = jobsOf(git, name)
    const forge = serverOf(git, name)
    if (!('commits' in forge)) return forge
    const url = publicUrl(forge.url)
    const sorry = `error: failed to push some refs to '${url}'\n`
    if (!Array.isArray(jobs)) return jobs.code === 1 ? { ...jobs, err: jobs.err + sorry } : jobs
    if (jobs.length === 0) return { err: 'Everything up-to-date\n' }

    const [force, lease] = [opts.has('--force', '-f') || opts.rest.some((word) => word.startsWith('+')), opts.has('--force-with-lease')]
    const ghosts = jobs.filter(({ id, target }) => id === null && !forge.branches[target] && !forge.tags[target])
    if (ghosts.length > 0) return { err: ghosts.map(({ target }) => `error: unable to delete '${target}': remote ref does not exist\n`).join('') + sorry, code: 1 }

    let next: Forge = forge
    let mine: Repo = repo
    let [lines, remote, tips] = ['', '', '']
    const sent: string[] = []
    for (const job of jobs) {
      const { id, source, target, tag } = job
      const old = (tag ? forge.tags : forge.branches)[target]
      const refused = refusal(repo, forge, name, job, force, lease)
      if (refused) {
        lines += refLine('!', '[rejected]', source, target, ` (${refused})`)
        const text = refused === 'non-fast-forward' && source !== branchOf(repo) ? HINTS.other : HINTS[refused as keyof typeof HINTS]
        if (text && !tips.includes(hint(text))) tips += hint(text)
        continue
      }
      if (old === id) continue
      if (!tag && forge.locked.includes(target)) {
        remote = 'remote: GitLab: You are not allowed to push code to protected branches on this project.\n'
        lines += id ? refLine('!', '[remote rejected]', source, target, ' (pre-receive hook declined)') : ` ! [remote rejected] ${target} (pre-receive hook declined)\n`
        if (id) sent.push(id)
        continue
      }
      const ref = `${name}/${target}`
      if (id === null) {
        lines += ` - ${'[deleted]'.padEnd(17)} ${target}\n`
        const { [target]: _, ...branches } = next.branches
        const { [ref]: __, ...tracking } = mine.tracking
        next = { ...next, branches }
        mine = { ...mine, tracking }
        continue
      }
      sent.push(id)
      const straight = old && repo.commits[old] && ancestors(repo.commits, [id]).has(old)
      lines += !old ? refLine('*', tag ? '[new tag]' : '[new branch]', source, target) : straight ? refLine(' ', `${short(old)}..${short(id)}`, source, target) : refLine('+', `${short(old)}...${short(id)}`, source, target, ' (forced update)')
      const commits = { ...next.commits, ...Object.fromEntries([...ancestors(repo.commits, [id])].map((item) => [item, repo.commits[item]!])) }
      next = { ...next, commits, ...(tag ? { tags: { ...next.tags, [target]: id } } : { branches: { ...next.branches, [target]: id } }) }
      if (!tag) mine = { ...mine, tracking: { ...mine.tracking, [ref]: id } }
    }

    let out = ''
    if (opts.has('-u', '--set-upstream')) {
      for (const { id, source, target, tag } of jobs) {
        const branch = source === 'HEAD' ? branchOf(repo) : source
        if (!id || tag || !branch || !repo.branches[branch] || next.branches[target] !== id) continue
        mine = { ...mine, upstream: { ...mine.upstream, [branch]: `${name}/${target}` } }
        out += `branch '${branch}' set up to track '${name}/${target}'.\n`
      }
    }
    if (!lines) return { repo: mine, out, err: 'Everything up-to-date\n' }
    const failed = lines.includes(' ! ')
    const traffic = ctx.tty && sent.length > 0 ? progress(repo, forge, sent) : ''
    return { repo: mine, forge: next, err: `${traffic}${remote}To ${url}\n${lines}${failed ? sorry + tips : ''}`, out, code: failed ? 1 : 0 }
  },
}

/** Ветки, которые можно назвать после имени сервера. */
export const pushable = (repo: Repo) => [...refsOf(repo).filter(({ kind }) => kind !== 'remote').map(({ text }) => text), ...(headId(repo) ? ['HEAD'] : [])]
