import { absolute, exists, find, isError, makeDir } from '@/core/shell/fs'
import { fatal, hint, notHere, settled, shownIn, specsOf, type Git, type Step, type Sub } from '../command'
import { emptyRepo } from '../build'
import { setting } from '../config'
import { putRepo } from '../disk'
import { headFiles } from '../history'
import { ignorer } from '../ignore'
import { matching, quoted } from '../paths'
import { conflictsOf, shortStatus, statusText } from '../status'
import type { Files } from '../types'

/** Начало работы и индекс: init, status, add, rm, mv. */

export const init: Sub = {
  manual: { about: 'заводит историю в этой папке', flags: { '-b': 'как назвать первую ветку' }, takes: ['-b'], args: ['в какой папке'] },
  anywhere: ({ ctx, opts }) => {
    const { m, user } = ctx
    const folder = absolute(m, opts.rest[0] ?? '.')
    if (folder === '/') return { err: 'тренажёр: весь диск под git не берут, перейди в папку проекта\n', code: 1 }
    if (m.disk[`${folder}/.git`]) return { out: `Reinitialized existing Git repository in ${folder}/.git/\n` }
    const made = exists(m, folder) ? m : makeDir(m, folder, user)
    const spot = isError(made) ? made : makeDir(made, `${folder}/.git`, user)
    if (isError(made) || isError(spot)) return { err: `${folder}/.git: Permission denied\n`, code: 1 }
    const branch = opts.get('-b') ?? setting(m, user, null, 'init.defaultbranch') ?? 'main'
    return { m: putRepo(spot, folder, emptyRepo(branch), user), out: `Initialized empty Git repository in ${folder}/.git/\n` }
  },
}

export const status: Sub = {
  manual: { about: 'говорит, что поменялось, что готово к коммиту и на какой ты ветке', flags: { '-s': 'коротко: две буквы и имя файла', '--short': 'то же, что -s', '-b': 'вместе с -s: ещё и ветка', '--ignored': 'вместе с -s: показать и спрятанное', '--porcelain': 'коротко и без цвета, для скриптов' } },
  run: (git) => {
    const { ctx, repo, files, opts } = git
    if (opts.rest.length > 0 || git.paths) return notHere('git status здесь говорит обо всём проекте сразу, файл не называй')
    const view = { shown: shownIn(git), tty: ctx.tty }
    if (opts.has('--porcelain')) return { out: shortStatus(repo, files, { branch: opts.has('-b') }) }
    if (opts.has('-s', '--short')) return { out: shortStatus(repo, files, { ...view, branch: opts.has('-b'), ignored: opts.has('--ignored') }) }
    return { out: statusText(repo, files, view) }
  },
}

export const add: Sub = {
  manual: {
    about: 'кладёт правки в индекс: они войдут в следующий коммит',
    flags: { '-A': 'всё в проекте: новое, изменённое и удалённое', '--all': 'то же, что -A', '-u': 'только файлы, о которых git уже знает', '-f': 'даже если файл спрятан в .gitignore' },
    args: ['какой файл; точка значит «всё в этой папке»'],
  },
  run: (git) => {
    const { repo, files, opts, paths } = git
    const words = [...opts.rest, ...(paths ?? [])]
    const everything = opts.has('-A', '--all', '-u')
    if (words.length === 0 && !everything) return { err: `Nothing specified, nothing added.\n${hint(`Maybe you wanted to say 'git add .'?\nTurn this message off by running\n"git config advice.addEmptyPathspec false"`)}` }
    const specs = words.length > 0 ? specsOf(git, words) : ['']
    if (!Array.isArray(specs)) return specs
    const known = new Set([...Object.keys(repo.index), ...conflictsOf(repo)])
    const hidden = ignorer(files)
    const taken = new Set<string>()
    const refused: string[] = []
    for (const [at, spec] of specs.entries()) {
      const fits = matching(spec, new Set([...Object.keys(files), ...known]))
      const loose = fits.filter((path) => !known.has(path) && hidden(path))
      const folder = find(git.ctx.m, `${git.root}/${spec}`, git.ctx.user)
      if (fits.length === 0 && (isError(folder) || folder.node.kind !== 'dir')) return fatal(`pathspec '${words[at]}' did not match any files`)
      // Спрятанное молча пропускаем, пока его не назвали прямо.
      if (loose.length > 0 && loose.length === fits.length && spec !== '' && !opts.has('-f')) refused.push(spec)
      for (const path of fits) if ((known.has(path) || !opts.has('-u')) && (opts.has('-f') || !loose.includes(path))) taken.add(path)
    }
    const index = { ...repo.index }
    for (const path of taken) {
      if (files[path] === undefined) delete index[path]
      else index[path] = files[path]
    }
    const next = { ...settled(repo, taken), index }
    if (refused.length === 0) return { repo: next }
    return { repo: next, err: `The following paths are ignored by one of your .gitignore files:\n${refused.map((path) => `${path}\n`).join('')}${hint('Use -f if you really want to add them.\nTurn this message off by running\n"git config advice.addIgnoredFile false"')}`, code: 1 }
  },
}

/** Почему rm не решается: файл остался бы без единой копии. */
function guard({ repo, files }: Git, paths: string[], cached: boolean): string {
  const head = headFiles(repo)
  const groups: Record<'both' | 'staged' | 'local', string[]> = { both: [], staged: [], local: [] }
  for (const path of paths) {
    const staged = repo.index[path] !== head[path]
    const local = files[path] !== undefined && files[path] !== repo.index[path]
    if (staged && local) groups.both.push(path)
    else if (!cached && staged) groups.staged.push(path)
    else if (!cached && local) groups.local.push(path)
  }
  const say = (list: string[], text: string, way: string) => (list.length === 0 ? '' : `error: the following ${list.length === 1 ? 'file has' : 'files have'} ${text}:\n${list.map((path) => `    ${path}\n`).join('')}(${way})\n`)
  const keep = 'use --cached to keep the file, or -f to force removal'
  return say(groups.both, 'staged content different from both the\nfile and the HEAD', 'use -f to force removal') + say(groups.staged, 'changes staged in the index', keep) + say(groups.local, 'local modifications', keep)
}

export const rm: Sub = {
  manual: { about: 'удаляет файл и из папки, и из следующего коммита', flags: { '--cached': 'только из индекса: файл в папке останется', '-r': 'папку целиком', '-f': 'даже если правки нигде не сохранены' }, args: ['какой файл'] },
  run: (git) => {
    const { repo, files, opts, paths } = git
    const words = [...opts.rest, ...(paths ?? [])]
    if (words.length === 0) return fatal('No pathspec was given. Which files should I remove?')
    const specs = specsOf(git, words)
    if (!Array.isArray(specs)) return specs
    const known = [...new Set([...Object.keys(repo.index), ...conflictsOf(repo)])].sort()
    const chosen: string[] = []
    for (const [at, spec] of specs.entries()) {
      const fits = matching(spec, known)
      if (fits.length === 0) return fatal(`pathspec '${words[at]}' did not match any files`)
      if (!fits.includes(spec) && !/[*?[]/.test(spec) && !opts.has('-r')) return fatal(`not removing '${words[at]}' recursively without -r`)
      chosen.push(...fits)
    }
    const cached = opts.has('--cached')
    const reason = opts.has('-f') ? '' : guard(git, chosen.filter((path) => !conflictsOf(repo).includes(path)), cached)
    if (reason) return { err: reason, code: 1 }
    const without = (all: Files) => Object.fromEntries(Object.entries(all).filter(([path]) => !chosen.includes(path)))
    return { repo: { ...settled(repo, chosen), index: without(repo.index) }, files: cached ? files : without(files), out: chosen.map((path) => `rm '${path}'\n`).join('') }
  },
}

export const mv: Sub = {
  manual: { about: 'переименовывает файл и сразу кладёт это в индекс', flags: { '-f': 'поверх того, что уже есть' }, args: ['что', 'куда'] },
  run: (git): Step => {
    const { repo, files, opts, ctx, root } = git
    const specs = specsOf(git, opts.rest)
    if (!Array.isArray(specs)) return specs
    const target = specs.at(-1)
    if (specs.length < 2 || target === undefined) return { err: 'usage: git mv [-v] [-f] [-n] [-k] <source> <destination>\n   or: git mv [-v] [-f] [-n] [-k] <source>... <destination-directory>\n', code: 129 }
    const place = find(ctx.m, `${root}/${target}`, ctx.user)
    const intoFolder = target === '' || (!isError(place) && place.node.kind === 'dir')
    if (specs.length > 2 && !intoFolder) return fatal(`destination '${opts.rest.at(-1)}' is not a directory`)
    const [index, folder] = [{ ...repo.index }, { ...files }]
    for (const source of specs.slice(0, -1)) {
      const to = intoFolder ? [target, source.split('/').at(-1)].filter(Boolean).join('/') : target
      const moved = matching(source, Object.keys(repo.index))
      const pair = `source=${quoted(source)}, destination=${quoted(to)}`
      if (moved.length === 0) return fatal(`${Object.keys(files).some((path) => path === source || path.startsWith(`${source}/`)) ? 'not under version control' : 'bad source'}, ${pair}`)
      if (files[to] !== undefined && !opts.has('-f')) return fatal(`destination exists, ${pair}`)
      for (const path of moved) {
        const next = to + path.slice(source.length)
        index[next] = index[path]!
        delete index[path]
        if (folder[path] === undefined) continue
        folder[next] = folder[path]
        delete folder[path]
      }
    }
    return { repo: { ...repo, index }, files: folder }
  },
}
