import { FS_TEXT, isError, readFile, textOf, writeFile } from '@/core/shell/fs'
import { fatal, type Place, type Sub } from '../command'
import { configText, globalPairs, globalPath, parseConfig, setConfig, setting } from '../config'
import { putRepo } from '../disk'

/** git config: своё имя, почта и привычки. Общие настройки лежат в ~/.gitconfig, их можно открыть и глазами. */

/** Записать общую настройку в ~/.gitconfig. null - убрать. */
function writeGlobal({ ctx, opts }: Place, key: string, value: string | null) {
  const path = globalPath(ctx.m, ctx.user)
  const next = writeFile(ctx.m, path, setConfig(textOf(ctx.m, path), key, value, opts.has('--add')), ctx.user)
  return isError(next) ? { err: `error: could not lock config file ${path}: ${FS_TEXT[next]}\n`, code: 255 } : { m: next }
}

export const config: Sub = {
  manual: {
    about: 'настройки git: имя, почта, привычки',
    flags: { '--global': 'для всех проектов этого пользователя', '--local': 'только для этого проекта', '--list': 'показать всё, что настроено', '-l': 'то же, что --list', '--get': 'показать одно значение', '--unset': 'убрать настройку', '--add': 'дописать ещё одно значение к тем, что есть', '--edit': 'открыть файл настроек в редакторе', '-e': 'то же, что --edit' },
    args: ['что настроить: user.name, user.email', 'значение'],
  },
  anywhere: (at) => {
    const { ctx, root, repo, opts } = at
    const { m, user } = ctx
    const everywhere = opts.has('--global')
    const local = repo ? parseConfig(configText(repo)) : []
    if (opts.has('--list', '-l')) {
      if (opts.has('--local') && !repo) return fatal('--local can only be used inside a git repository')
      const pairs = everywhere ? globalPairs(m, user) : opts.has('--local') ? local : [...globalPairs(m, user), ...local]
      return { out: pairs.map(([key, value]) => `${key}=${value}\n`).join('') }
    }
    if (opts.has('--edit', '-e')) {
      if (!everywhere) return { err: 'тренажёр: в редакторе здесь открываются только общие настройки: git config --global --edit\n', code: 1 }
      const path = globalPath(m, user)
      const file = readFile(m, path, user)
      return { edit: { path, text: isError(file) ? "# This is Git's per-user configuration file.\n[user]\n# Please adapt and uncomment the following lines:\n#\tname = \n#\temail = \n" : file.text, fresh: isError(file) } }
    }
    const [key, value, ...more] = opts.rest
    if (!key) return { err: 'usage: git config [<options>]\n', code: 129 }
    if (!key.includes('.')) return { err: `error: key does not contain a section: ${key}\n`, code: 2 }
    if (more.length > 0) return { err: 'error: wrong number of arguments, should be from 1 to 2\n', code: 129 }
    if (value === undefined && !opts.has('--unset')) {
      const name = key.toLowerCase()
      const found = everywhere ? globalPairs(m, user).findLast(([item]) => item === name)?.[1] : opts.has('--local') ? local.findLast(([item]) => item === name)?.[1] : (local.findLast(([item]) => item === name)?.[1] ?? setting(m, user, repo, name))
      return found === undefined ? { code: 1 } : { out: `${found}\n` }
    }
    const next = opts.has('--unset') ? null : value!
    if (everywhere) return next === null && setting(m, user, null, key.toLowerCase()) === undefined ? { code: 5 } : writeGlobal(at, key, next)
    if (!repo || !root) return fatal('not in a git directory')
    const { [key]: old, ...rest } = repo.config ?? {}
    if (next === null && old === undefined) return { code: 5 }
    return { m: putRepo(m, root, { ...repo, config: next === null ? rest : { ...rest, [key]: next } }, user) }
  },
}
