import { fatal, hint, unmerged, type Step, type Sub } from '../command'
import { setting } from '../config'
import { ancestors, branchOf, headId } from '../history'
import { conflictsOf } from '../status'
import { mergeInto, mergeTitle } from './merge'
import { dirtyText, rebaseOnto } from './rebase'
import { defaultRemote, fetchFrom, publicUrl, serverOf } from './server'

/** Забрать с сервера и сразу соединить со своей веткой: это fetch и потом merge или rebase. */

const DIVERGED = `You have divergent branches and need to specify how to reconcile them.
You can do so by running one of the following commands sometime before
your next pull:

  git config pull.rebase false  # merge
  git config pull.rebase true   # rebase
  git config pull.ff only       # fast-forward only

You can replace "git config" with "git config --global" to set a default
preference for all repositories. You can also pass --rebase, --no-rebase,
or --ff-only on the command line to override the configured default per
invocation.`

const NO_PAIR = (branch: string | null, remote: string, rebase: boolean) => `${branch ? 'There is no tracking information for the current branch.' : 'You are not currently on a branch.'}
Please specify which branch you want to ${rebase ? 'rebase against' : 'merge with'}.
See git-pull(1) for details.

    git pull <remote> <branch>

${branch ? `If you wish to set tracking information for this branch you can do so with:\n\n    git branch --set-upstream-to=${remote}/<branch> ${branch}\n\n` : ''}`

export const pull: Sub = {
  manual: {
    about: 'забирает с сервера новое и соединяет со своей веткой',
    flags: { '--rebase': 'свои коммиты поставить поверх чужих, история останется ровной', '-r': 'то же, что --rebase', '--no-rebase': 'соединить коммитом слияния', '--ff-only': 'только сдвинуть метку вперёд, иначе отказаться', '--no-edit': 'взять готовую подпись, редактор не открывать' },
    args: ['с какого сервера', 'какую ветку'],
  },
  run: (git) => {
    const { repo, files, opts, ctx } = git
    const branch = branchOf(repo)
    if (conflictsOf(repo).length > 0) return unmerged('Pulling')
    if (repo.pending?.kind === 'merge') return { err: `error: You have not concluded your merge (MERGE_HEAD exists).\n${hint('Please, commit your changes before merging.')}fatal: Exiting because of unfinished merge.\n`, code: 128 }
    if (!opts.rest[0] && Object.keys(repo.remotes ?? {}).length === 0) return fatal('No remote repository specified.  Please, specify either a URL or a\nremote name from which new revisions should be fetched.')

    const chosen = setting(ctx.m, ctx.user, repo, 'pull.rebase')
    const ff = setting(ctx.m, ctx.user, repo, 'pull.ff')
    // Как соединять: ключ важнее настройки, а без обоих git гадать не станет.
    const rebase = opts.has('--rebase', '-r') ? true : opts.has('--no-rebase') ? false : opts.has('--ff-only') || chosen === undefined ? null : chosen === 'true'
    const ffOnly = opts.has('--ff-only') || (ff === 'only' && rebase === null)
    if (rebase) {
      const dirty = dirtyText({ repo, files }, 'pull with rebase')
      if (dirty) return { err: dirty, code: 128 }
    }

    const [name = defaultRemote(repo), only] = opts.rest
    const server = serverOf(git, name)
    if (!('commits' in server)) return server
    const pair = only ?? (repo.upstream[branch ?? '']?.startsWith(`${name}/`) ? repo.upstream[branch!]!.slice(name.length + 1) : undefined)
    if (only !== undefined && !server.branches[only]) return fatal(`couldn't find remote ref ${only}`)
    const { repo: got, text } = fetchFrom(repo, server, name, { only })
    const lead = (step: Step): Step => ({ ...step, repo: step.repo ?? got, err: text + (step.err ?? '') })
    if (pair === undefined) return lead({ err: NO_PAIR(branch, name, rebase === true), code: 1 })
    const id = server.branches[pair]
    if (!id) return lead({ err: `Your configuration specifies to merge with the ref 'refs/heads/${pair}'\nfrom the remote, but no such ref was fetched.\n`, code: 1 })

    const here = headId(got)
    const straight = !here || ancestors(got.commits, [id]).has(here)
    const done = here !== null && ancestors(got.commits, [here]).has(id)
    if (!straight && !done && rebase === null && !ffOnly && ff === undefined) return lead({ err: `${hint(DIVERGED)}fatal: Need to specify how to reconcile divergent branches.\n`, code: 128 })
    const action = ['pull', ...ctx.args.slice(1)].join(' ')
    if (rebase && !straight) return lead(rebaseOnto({ ...git, repo: got }, id, id, action))
    return lead(mergeInto({ ...git, repo: got }, { id, label: id, message: mergeTitle(got, `branch '${pair}' of ${publicUrl(server.url).replace(/\.git$/, '')}`), action, ffOnly: ffOnly && !done, quiet: opts.has('--no-edit') }))
  },
}
