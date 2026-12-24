import { ambiguous, failed, fatal, gitDate, notHere, type Git, type Step, type Sub } from '../command'
import { folderFiles, putFiles, putRepo } from '../disk'
import { ancestors, filesAt, headId, mergeBase, resolve, subjectOf, walk, type Commits } from '../history'
import { fileChanges, newsText, statText } from '../patch'
import type { Commit, Repo } from '../types'
import { goTo } from './switch'

/** Поиск коммита, после которого сломалось: каждый ответ «верно» или «сломано» отбрасывает половину. */

/** Середина списка: коммит, который отрежет ближе всего к половине. Выбор тот же, что у git: перенесён из bisect.c. */
function middle(commits: Commits, bad: string, good: string[]): { id: string; reaches: number; all: number } {
  const cleared = ancestors(commits, good)
  const list = walk(commits, [bad], cleared).map(({ id }) => id).reverse()
  const all = list.length
  const inside = new Set(list)
  const parents = (id: string) => commits[id]!.parents.filter((parent) => inside.has(parent))
  const weight = new Map<string, number>()
  const halfway = (id: string) => Math.abs(2 * weight.get(id)! - all) <= 1
  const answer = (id: string) => ({ id, reaches: weight.get(id)!, all })
  for (const id of list) if (parents(id).length === 0) weight.set(id, 1)
  for (const id of list) {
    if (parents(id).length < 2) continue
    weight.set(id, [...ancestors(commits, [id])].filter((item) => inside.has(item)).length)
    if (halfway(id)) return answer(id)
  }
  while (weight.size < all) {
    for (const id of list) {
      if (weight.has(id)) continue
      const known = parents(id).find((parent) => weight.has(parent))
      if (!known) continue
      weight.set(id, weight.get(known)! + 1)
      if (halfway(id)) return answer(id)
    }
  }
  const value = (id: string) => Math.min(weight.get(id)!, all - weight.get(id)!)
  return answer(list.reduce((best, id) => (value(id) > value(best) ? id : best)))
}

/** Сколько ещё шагов: логарифм, но у чисел чуть больше степени двойки на один меньше. */
function stepsLeft(all: number): number {
  if (all < 3) return 0
  const n = Math.floor(Math.log2(all))
  return 2 ** n < 3 * (all - 2 ** n) ? n : n - 1
}

const many = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

function verdict(repo: Repo, commit: Commit, tty: boolean): string {
  const changes = fileChanges(filesAt(repo, commit.parents[0]), commit.files)
  return `${commit.id} is the first bad commit\ncommit ${commit.id}\nAuthor: ${commit.author}\nDate:   ${gitDate(commit.at)}\n\n${commit.message.split('\n').map((line) => `    ${line}\n`).join('')}\n${statText(changes, tty)}${newsText(changes)}`
}

/** Что делать после новой отметки: ждать вторую границу, показать виноватого или встать на середину. */
function next(git: Git, repo: Repo): Step {
  const { good, bad } = repo.bisect!
  if (!bad || good.length === 0) return { repo, out: `status: ${!bad && good.length === 0 ? 'waiting for both good and bad commits' : bad ? 'waiting for good commit(s), bad commit known' : `waiting for bad commit, ${many(good.length, 'good commit')} known`}\n` }
  const stand = (id: string, said: string): Step => {
    const step = goTo({ repo, files: git.files }, { id, name: id }, { brief: true })
    return step.repo ? { repo: step.repo, files: step.files, out: `${said}[${id}] ${subjectOf(repo.commits[id]!.message)}\n` } : step
  }
  for (const id of good) {
    if (ancestors(repo.commits, [bad]).has(id)) continue
    const base = mergeBase(repo.commits, id, bad)
    if (base === bad || !base) return { repo, err: 'Some good revs are not ancestors of the bad rev.\ngit bisect cannot work properly in this case.\nMaybe you mistook good and bad revs?\n', code: 1 }
    if (!good.includes(base)) return stand(base, 'Bisecting: a merge base must be tested\n')
  }
  const { id, reaches, all } = middle(repo.commits, bad, good)
  if (id === bad) return { repo, out: verdict(repo, repo.commits[id]!, git.ctx.tty) }
  return stand(id, `Bisecting: ${many(all - reaches - 1, 'revision')} left to test after this (roughly ${many(stepsLeft(all), 'step')})\n`)
}

const mark = (kind: 'good' | 'bad') => (git: Git): Step => {
  const { repo, opts } = git
  if (!repo.bisect) return { err: 'You need to start by "git bisect start"\n\n', code: 1 }
  const ids: string[] = []
  for (const word of opts.rest.length > 0 ? opts.rest : ['HEAD']) {
    const id = resolve(repo, word)
    if (!id) return { err: `error: Bad rev input: ${word}\n`, code: 1 }
    ids.push(id)
  }
  const bisect = kind === 'bad' ? { ...repo.bisect, bad: ids[0]! } : { ...repo.bisect, good: [...new Set([...repo.bisect.good, ...ids])] }
  return next(git, { ...repo, bisect })
}

const NEED = 'You can use "git bisect bad" and "git bisect good" for that.'

/** Проверять самому: запускать программу на каждой остановке. Код 0 - верно, от 1 до 124 - сломано. */
function auto(git: Git): Step {
  const { root, ctx, opts } = git
  const words = opts.rest
  if (!git.repo.bisect) return failed(`You need to start by "git bisect start".\nYou then need to give me at least one bad and good revision.\n${NEED}`)
  if (!git.repo.bisect.bad || git.repo.bisect.good.length === 0) return failed(`You need to give me at least one bad and good revision.\n${NEED}`)
  if (words.length === 0 || !git.launch) return failed('bisect run failed: no command provided.')
  const title = words.map((word) => `'${word}'`).join(' ')
  let { repo, files } = git
  let { m } = ctx
  let out = ''
  for (;;) {
    m = putRepo(putFiles(m, root, files, ctx.user), root, repo, ctx.user)
    const tried = git.launch({ ...ctx, m, stdin: null }, words)
    m = tried.m ?? m
    const code = tried.code ?? 0
    out += `running ${title}\n${tried.err ?? ''}${tried.out ?? ''}`
    if (code === 125) return { m, repo, files, out, ...notHere('код 125 значит «этот коммит не проверить», пропускать коммиты здесь нельзя') }
    if (code >= 126) return { m, repo, files, out, ...failed(code < 128 ? `bogus exit code ${code} for good revision` : `bisect run failed: exit code ${code} from ${title} is < 0 or >= 128`) }
    const here = headId(repo)!
    const { good, start } = repo.bisect!
    const step = next({ ...git, files: folderFiles(m, root) }, { ...repo, bisect: code === 0 ? { ...repo.bisect!, good: [...new Set([...good, here])] } : { good, start, bad: here } })
    out += step.out ?? ''
    repo = step.repo ?? repo
    files = step.files ?? folderFiles(m, root)
    if (step.err || !step.repo) return { m, repo, files, out, err: step.err, code: 1 }
    if (headId(repo) === here) return { m, repo, files, out: `${out}bisect found first bad commit\n` }
  }
}

const WHERE = ['о каком коммите; без слова — о том, на котором стоишь']

export const bisect: Sub = {
  manual: { about: 'находит коммит, после которого сломалось, делением пополам' },
  run: ({ opts }) => (opts.rest.length > 0 ? notHere(`git bisect ${opts.rest[0]} здесь не работает. Есть start, good, bad, run и reset`) : notHere('после git bisect пишут, что сделать: start, good, bad, run или reset')),
  sub: {
    run: {
      manual: { about: 'проверяет сам: запускает команду на каждой остановке и смотрит на код выхода', args: ['какую команду: код 0 значит «верно», 1 — «сломано»'] },
      raw: true,
      run: auto,
    },
    start: {
      manual: { about: 'начинает поиск', args: ['где сломано', 'где было верно'] },
      run: (git) => {
        const { repo, opts, files } = git
        const [bad, ...good] = opts.rest
        const ids = opts.rest.map((word) => resolve(repo, word))
        const lost = opts.rest[ids.indexOf(null)]
        if (lost !== undefined) return ambiguous(lost)
        if (!headId(repo)) return fatal('bad HEAD - I need a HEAD')
        // Поиск уже шёл: возвращаемся туда, откуда его начали.
        const back = repo.bisect && 'branch' in repo.bisect.start ? goTo({ repo, files }, { branch: repo.bisect.start.branch, id: repo.branches[repo.bisect.start.branch] ?? null, name: repo.bisect.start.branch }) : null
        const from = back?.repo ?? repo
        return next({ ...git, files: back?.files ?? files }, { ...from, bisect: { start: from.head, bad: bad === undefined ? null : ids[0]!, good: good.map((_, at) => ids[at + 1]!) } })
      },
    },
    good: { manual: { about: 'в этом коммите ещё верно', args: WHERE }, run: mark('good') },
    bad: { manual: { about: 'в этом коммите уже сломано', args: WHERE }, run: mark('bad') },
    reset: {
      manual: { about: 'заканчивает поиск и возвращает туда, откуда начали' },
      run: ({ repo, files }) => {
        if (!repo.bisect) return { out: 'We are not bisecting.\n' }
        const { start } = repo.bisect
        const calm = { ...repo, bisect: null }
        return 'branch' in start ? goTo({ repo: calm, files }, { branch: start.branch, id: repo.branches[start.branch] ?? null, name: start.branch }) : goTo({ repo: calm, files }, { id: start.commit, name: start.commit })
      },
    },
  },
}
