import { green, red } from '@/shared/bench/ansi'
import { failed, fatal, isStep, noted, nowOf, signer, type Git, type Step, type Sub } from '../command'
import { aheadBehind, ancestors, branchOf, headId, refsOf, resolve, subjectOf } from '../history'
import { globSource } from '../ignore'
import { short } from '../objects'
import { detachedText } from '../status'
import type { Repo } from '../types'
import { clean } from './commit'

/** Метки на коммитах: branch и tag. */

const validName = (name: string) => !/^[-/]|\.\.|[\s~^:?*[\\]|@\{|\/$|\.lock$|\.$/.test(name) && name !== '@' && name !== ''

/** Новая ветка от места start. Если это ветка сервера, git сразу их связывает и говорит об этом. */
export function createBranch(repo: Repo, name: string, start = 'HEAD', again = false, lost = (word: string) => `not a valid object name: '${word}'`): Step {
  if (!validName(name)) return fatal(`'${name}' is not a valid branch name`)
  if (repo.branches[name] && !again) return fatal(`a branch named '${name}' already exists`)
  const id = resolve(repo, start)
  if (!id) return fatal(start === 'HEAD' ? `not a valid object name: '${branchOf(repo) ?? 'HEAD'}'` : lost(start))
  const pair = repo.tracking[start] ? start : null
  return { repo: { ...repo, branches: { ...repo.branches, [name]: id }, ...(pair && { upstream: { ...repo.upstream, [name]: pair } }) }, out: pair ? `branch '${name}' set up to track '${pair}'.\n` : '' }
}

function list({ repo, opts, ctx }: Git): Step {
  const paint = (color: (text: string) => string, text: string) => (ctx.tty ? color(text) : text)
  const here = headId(repo)
  const current = branchOf(repo)
  const place = repo.pending?.kind === 'rebase' ? `(no branch, rebasing ${repo.pending.branch || 'detached HEAD'})` : repo.bisect && 'branch' in repo.bisect.start ? `(no branch, bisect started on ${repo.bisect.start.branch})` : `(${detachedText(repo)})`
  // --merged и --no-merged смотрят отсюда или от названного места.
  const merged = ancestors(repo.commits, [opts.rest[0] ? resolve(repo, opts.rest[0]) : here])
  const fits = (id: string) => (!opts.has('--merged') || merged.has(id)) && (!opts.has('--no-merged') || !merged.has(id))
  const refs = refsOf(repo).filter(({ kind, id }) => kind !== 'tag' && fits(id) && (opts.has('-a') || (kind === 'remote') === opts.has('-r')))
  const rows = [
    ...(current === null && here && !opts.has('-r') ? [{ name: place, id: here, now: true, remote: false }] : []),
    ...refs.map(({ text, kind, id }) => ({ name: kind === 'remote' && opts.has('-a') ? `remotes/${text}` : text, id, now: kind === 'branch' && text === current, remote: kind === 'remote' })),
  ]
  const long = opts.has('-v', '-vv')
  const width = Math.max(0, ...rows.map(({ name }) => name.length))
  const line = ({ name, id, now, remote }: (typeof rows)[number]) => {
    const shown = paint(now ? green : remote ? red : (text) => text, long ? name.padEnd(width) : name)
    if (name.endsWith('/HEAD')) return `  ${shown} -> ${repo.remoteHead}\n`
    if (!long) return `${now ? '* ' : '  '}${shown}\n`
    const pair = remote ? undefined : repo.upstream[name]
    const theirs = pair && repo.tracking[pair]
    const [ahead, behind] = theirs ? aheadBehind(repo.commits, id, theirs) : [0, 0]
    const words = !pair ? [] : theirs ? [ahead && `ahead ${ahead}`, behind && `behind ${behind}`].filter(Boolean) : ['gone']
    const note = opts.has('-vv') && pair ? `[${pair}${words.length > 0 ? `: ${words.join(', ')}` : ''}] ` : words.length > 0 ? `[${words.join(', ')}] ` : ''
    return `${now ? '* ' : '  '}${shown} ${short(id)} ${note}${subjectOf(repo.commits[id]!.message)}\n`
  }
  return { out: rows.map(line).join('') }
}

function remove({ repo, root, opts }: Git): Step {
  if (opts.rest.length === 0) return fatal('branch name required')
  const force = opts.has('-D')
  let next = repo
  let [out, err] = ['', '']
  for (const name of opts.rest) {
    const id = next.branches[name]
    const pair = next.upstream[name]
    if (!id) err += `error: branch '${name}' not found.\n`
    else if (branchOf(next) === name) err += `error: cannot delete branch '${name}' used by worktree at '${root}'\n`
    else {
      const here = headId(next)
      const inside = (tip: string | null | undefined) => Boolean(tip) && ancestors(next.commits, [tip]).has(id)
      // Влита ли ветка, git смотрит по её паре на сервере, а если пары нет - по тому, где ты стоишь.
      const safe = pair && next.tracking[pair] ? inside(next.tracking[pair]) : inside(here)
      if (!force && !safe) {
        if (inside(here)) err += `warning: not deleting branch '${name}' that is not yet merged to\n         'refs/remotes/${pair}', even though it is merged to HEAD.\n`
        err += `error: the branch '${name}' is not fully merged.\nIf you are sure you want to delete it, run 'git branch -D ${name}'\n`
        continue
      }
      if (!force && !inside(here)) err += `warning: deleting branch '${name}' that has been merged to\n         'refs/remotes/${pair}', but not yet merged to HEAD.\n`
      const { [name]: _, ...branches } = next.branches
      const { [name]: __, ...upstream } = next.upstream
      next = { ...next, branches, upstream }
      out += `Deleted branch ${name} (was ${short(id)}).\n`
    }
  }
  return { repo: next, out, err, code: /^error/m.test(err) ? 1 : 0 }
}

function rename({ repo, opts }: Git): Step {
  const to = opts.rest.at(-1)
  const from = opts.rest.length > 1 ? opts.rest[0]! : branchOf(repo)
  if (!to) return fatal('branch name required')
  if (!from) return fatal('cannot rename the current branch while not on any.')
  if (!validName(to)) return fatal(`'${to}' is not a valid branch name`)
  if (repo.branches[to] && from !== to && !opts.has('-M')) return fatal(`a branch named '${to}' already exists`)
  const id = repo.branches[from]
  if (!id && (headId(repo) !== null || branchOf(repo) !== from)) return fatal(`no branch named '${from}'`)
  const moved = <T,>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([name]) => name !== to || from === to).map(([name, value]) => [name === from ? to : name, value]))
  const next: Repo = { ...repo, branches: moved(repo.branches), upstream: moved(repo.upstream), head: branchOf(repo) === from ? { branch: to } : repo.head }
  return { repo: id && branchOf(repo) === from ? noted(next, id, `Branch: renamed refs/heads/${from} to refs/heads/${to}`) : next }
}

export const branch: Sub = {
  manual: {
    about: 'показывает ветки, заводит новую или удаляет',
    flags: {
      '-a': 'вместе с ветками сервера', '-r': 'только ветки сервера', '-v': 'с последним коммитом', '-vv': 'ещё и с парой на сервере', '-d': 'удалить, если уже влита', '-D': 'удалить в любом случае', '-m': 'переименовать', '-M': 'переименовать, даже если имя занято', '-f': 'переставить готовую ветку на другое место',
      '-u': 'связать с веткой сервера', '--set-upstream-to': 'то же, что -u', '--unset-upstream': 'забыть пару на сервере', '--show-current': 'только имя текущей', '--merged': 'только уже влитые сюда', '--no-merged': 'только ещё не влитые сюда',
    },
    takes: ['-u', '--set-upstream-to'],
    args: ['имя ветки', 'от какого места'],
  },
  run: (git) => {
    const { repo, opts } = git
    const current = branchOf(repo)
    if (opts.has('-d', '-D')) return remove(git)
    if (opts.has('-m', '-M')) return rename(git)
    if (opts.has('--show-current')) return { out: current ? `${current}\n` : '' }
    const [name = current, start] = opts.rest
    const pair = opts.get('-u', '--set-upstream-to')
    if (pair !== undefined || opts.has('--unset-upstream')) {
      if (!name || !repo.branches[name]) return fatal(`branch '${name ?? 'HEAD'}' does not exist`)
      const { [name]: old, ...upstream } = repo.upstream
      if (pair === undefined) return old ? { repo: { ...repo, upstream } } : fatal(`Branch '${name}' has no upstream information`)
      if (!repo.tracking[pair]) return failed(`the requested upstream branch '${pair}' does not exist`)
      return { repo: { ...repo, upstream: { ...upstream, [name]: pair } }, out: `branch '${name}' set up to track '${pair}'.\n` }
    }
    if (opts.rest.length === 0 || opts.has('--merged', '--no-merged')) return list(git)
    if (opts.has('-f') && name === current) return fatal(`cannot force update the branch '${name}' used by worktree at '${git.root}'`)
    return createBranch(repo, name!, start, opts.has('-f'))
  },
}

export const tag: Sub = {
  manual: { about: 'ставит на коммит постоянную метку: обычно это номер версии', flags: { '-a': 'с подписью: кто и зачем поставил', '-m': 'текст подписи', '-d': 'удалить метку', '-l': 'показать метки', '-f': 'переставить готовую' }, takes: ['-m'], args: ['имя метки: v1.4.2', 'на какой коммит'] },
  run: (git) => {
    const { repo, opts, ctx } = git
    const [name, target = 'HEAD'] = opts.rest
    if (!name || opts.has('-l')) return { out: Object.keys(repo.tags).filter((text) => !name || new RegExp(`^${globSource(name)}$`).test(text)).sort().map((text) => `${text}\n`).join('') }
    if (opts.has('-d')) {
      const id = repo.tags[name]
      if (!id) return failed(`tag '${name}' not found.`)
      const { [name]: _, ...tags } = repo.tags
      return { repo: { ...repo, tags }, out: `Deleted tag '${name}' (was ${short(id)})\n` }
    }
    if (!validName(name)) return fatal(`'${name}' is not a valid tag name.`)
    if (repo.tags[name] && !opts.has('-f')) return fatal(`tag '${name}' already exists`)
    const id = resolve(repo, target)
    if (!id) return fatal(`Failed to resolve '${target}' as a valid ref.`)
    const tags = { ...repo.tags, [name]: id }
    if (!opts.has('-a', '-m')) return { repo: { ...repo, tags } }
    const message = clean(opts.all('-m').join('\n\n'))
    if (!message) return { err: 'тренажёр: подпись метки здесь пишут сразу: git tag -a имя -m "текст"\n', code: 1 }
    const who = signer(git)
    if (isStep(who)) return who
    return { repo: { ...repo, tags, tagNotes: { ...repo.tagNotes, [name]: { message, author: who.who, at: nowOf(ctx) } } } }
  },
}
