import { bold } from '@/shared/bench/ansi'
import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import { clock, isoDay, parts, two } from '../format'
import { SHELL_PID } from '../expand'
import { exists, find, homeOf, isError, readFile } from '../fs'
import { COMMANDS, runScript, TOPICS } from '../run'
import type { Command, Machine, Result } from '../types'

export const topic = 'Кто я, где я и справка'

const help: Command = {
  builtin: true,
  manual: { about: 'что умеет этот учебный сервер', args: ['о какой команде'] },
  run: ({ m, args: [name] }) => {
    const usable = (command: Command) => !command.pkg || Boolean(m.packages[command.pkg])
    if (name) return man.run({ m, name: 'man', args: [name], user: m.user, env: {}, stdin: null, tty: true })
    const shown = TOPICS.map(({ topic: title, commands }) => {
      // Одно имя могут дать два раздела: показываем там, чья команда работает.
      const names = Object.keys(commands).filter((word) => usable(commands[word]!) && COMMANDS[word] === commands[word])
      return names.length > 0 ? `${bold(title)}\n  ${names.join('  ')}\n` : ''
    })
    return { out: `${shown.join('')}\nПодробно об одной: man ls. Дописать слово: Tab. Прошлые команды: стрелка вверх.\nМожно соединять через |, >, && и ставить впереди sudo.\n` }
  },
}

const pad = (words: [string, string][]) => {
  const width = Math.max(0, ...words.map(([word]) => word.length))
  return words.map(([word, text]) => `  ${word.padEnd(width)}  ${text}\n`).join('')
}

const man: Command = {
  manual: { about: 'справка о команде', args: ['о какой'] },
  run: ({ args }) => {
    const [name = '', sub] = args
    const command = COMMANDS[name]
    if (!name) return { err: "What manual page do you want?\nFor example, try 'man man'.\n", code: 1 }
    if (!command) return { err: `No manual entry for ${name}\n`, code: 16 }
    const inner = sub ? command.manual.sub?.[sub] : undefined
    const manual: Manual = inner ?? command.manual
    const { about, flags, sub: subs, args: words } = manual
    return {
      out: `${bold(inner ? `${name} ${sub}` : name)}: ${about}\n${words ? `Дальше пишут: ${words.join(', ')}\n` : ''}${flags && Object.keys(flags).length > 0 ? `Ключи, которые работают здесь:\n${pad(Object.entries(flags))}` : ''}${subs ? `Что умеет:\n${pad(Object.entries(subs).map(([word, item]) => [word, item.about]))}` : ''}`,
    }
  },
}

/** Вид даты: date +%F и похожие. */
const STAMPS: Record<string, (at: number) => string> = {
  F: isoDay,
  T: clock,
  Y: (at) => String(parts(at).year),
  m: (at) => two(parts(at).monthNumber),
  d: (at) => two(parts(at).day),
  H: (at) => two(parts(at).hours),
  M: (at) => two(parts(at).minutes),
  S: (at) => two(parts(at).seconds),
  s: (at) => String(Math.floor(at / 1000)),
}

const date: Command = {
  manual: { about: 'часы сервера', args: ['вид: +%F даст 2027-03-16'] },
  run: ({ m, args }) => {
    const { weekday, month, day, year } = parts(m.now)
    const format = args.find((word) => word.startsWith('+'))
    if (format) return { out: `${format.slice(1).replace(/%([A-Za-z])/g, (whole, letter: string) => STAMPS[letter]?.(m.now) ?? whole)}\n` }
    if (args.length > 0) return notHere('date здесь только показывает время: date или date +%F')
    return { out: `${weekday} ${month} ${String(day).padStart(2)} ${clock(m.now)} UTC ${year}\n` }
  },
}

const idText = (m: Machine, name: string) => {
  const user = m.users[name]!
  const number = (group: string) => m.users[group]?.uid ?? ({ sudo: 27, adm: 4, docker: 999, 'www-data': 33 } as Record<string, number>)[group] ?? 1001
  return `uid=${user.uid}(${name}) gid=${number(user.groups[0]!)}(${user.groups[0]}) groups=${user.groups.map((group) => `${number(group)}(${group})`).join(',')}\n`
}

const exit: Command = {
  builtin: true,
  manual: { about: 'выйти: из-под root обратно к себе, а если ты и так это ты, то с сервера' },
  run: ({ m }) => {
    if (m.user === 'root' && m.vars.SUDO_USER) {
      const { SUDO_USER, ...vars } = m.vars
      return { out: 'exit\n', m: { ...m, user: SUDO_USER, vars, cwd: isError(find(m, m.cwd, SUDO_USER)) ? homeOf(m, SUDO_USER) : m.cwd } }
    }
    return { out: `logout\nConnection to ${m.host} closed.\nтренажёр: на настоящем сервере связь бы закончилась. Здесь остаёмся.\n` }
  },
}

const exportCommand: Command = {
  builtin: true,
  manual: { about: 'отдаёт переменную всем программам, которые запустишь дальше', args: ['имя=значение'] },
  run: ({ m, args }) => {
    if (args.length === 0) return { out: m.exported.map((name) => `declare -x ${name}="${m.vars[name] ?? ''}"\n`).join('') }
    const vars = { ...m.vars }
    const names = args.map((word) => {
      const cut = word.indexOf('=')
      if (cut < 0) return word
      vars[word.slice(0, cut)] = word.slice(cut + 1)
      return word.slice(0, cut)
    })
    return { m: { ...m, vars, exported: [...new Set([...m.exported, ...names])] } }
  },
}

/** Проверки в скриптах: test -f файл, [ -d папка ]. */
function test({ m, args, user }: { m: Machine; args: string[]; user: string }): Result {
  const words = args.at(-1) === ']' ? args.slice(0, -1) : args
  const not = words[0] === '!'
  const [a = '', b, c] = not ? words.slice(1) : words
  const node = (path: string) => {
    const found = find(m, path, user)
    return isError(found) ? null : found.node
  }
  const answer =
    b === undefined ? a !== ''
    : a === '-f' ? node(b)?.kind === 'file'
    : a === '-d' ? node(b)?.kind === 'dir'
    : a === '-e' ? node(b) !== null
    : a === '-z' ? b === ''
    : a === '-n' ? b !== ''
    : b === '=' || b === '==' ? a === c
    : b === '!=' ? a !== c
    : b === '-eq' ? Number(a) === Number(c)
    : b === '-gt' ? Number(a) > Number(c)
    : b === '-lt' && Number(a) < Number(c)
  return { code: answer !== not ? 0 : 1 }
}

const bash: Command = {
  manual: { about: 'выполняет скрипт', flags: { '-n': 'только проверить, не выполняя', '-x': 'показывать каждую строку перед запуском' }, args: ['какой файл', 'слова для скрипта'] },
  run: (ctx) => {
    const opts = parseArgs(ctx, bash.manual)
    if (isResult(opts)) return opts
    const [path, ...params] = opts.rest
    if (!path) return notHere('ты и так в bash')
    const file = readFile(ctx.m, path, ctx.user)
    if (isError(file)) return { err: `bash: ${path}: ${file === 'EISDIR' ? 'Is a directory' : file === 'EACCES' ? 'Permission denied' : 'No such file or directory'}\n`, code: file === 'ENOENT' ? 127 : 126 }
    return opts.has('-n') ? {} : runScript(ctx.m, file.text, [path, ...params], ctx.user, 0, ctx.tty)
  },
}

const sleep: Command = {
  manual: { about: 'ждёт', args: ['сколько секунд'] },
  run: ({ m, user, args: [time = '0'], background }) => {
    const [, count, unit = ''] = /^([\d.]+)([smhd]?)$/.exec(time) ?? []
    if (count === undefined) return { err: `sleep: invalid time interval ‘${time}’\nTry 'sleep --help' for more information.\n`, code: 1 }
    const until = m.now + Number(count) * 1000 * ({ m: 60, h: 3600, d: 86_400 }[unit] ?? 1)
    if (!background) return { m: { ...m, now: until } }
    return { m: { ...m, nextPid: m.nextPid + 1, procs: [...m.procs, { pid: m.nextPid, ppid: SHELL_PID, user, command: `sleep ${time}`, cpu: 0, mem: 1.9, started: m.now, stat: 'S', ports: [], until }] } }
  },
}

const quiet = (code: number, about: string): Command => ({ manual: { about }, run: () => ({ code }) })

export const commands: Record<string, Command> = {
  help,
  man,
  uname: {
    manual: { about: 'какое здесь ядро и система', flags: { '-r': 'только версия ядра', '-a': 'всё сразу' } },
    run: ({ m, args }) => ({ out: args.includes('-a') ? `Linux ${m.host} 6.8.0-90-generic #91-Ubuntu SMP PREEMPT_DYNAMIC x86_64 x86_64 x86_64 GNU/Linux\n` : args.includes('-r') ? '6.8.0-90-generic\n' : 'Linux\n' }),
  },
  whoami: { manual: { about: 'под каким именем ты вошёл' }, run: ({ user }) => ({ out: `${user}\n` }) },
  id: { manual: { about: 'твоё имя, номер и группы', args: ['о ком'] }, run: ({ m, user, args: [name = user] }) => (m.users[name] ? { out: idText(m, name) } : { err: `id: ‘${name}’: no such user\n`, code: 1 }) },
  groups: { manual: { about: 'в каких ты группах' }, run: ({ m, user, args: [name = user] }) => ({ out: `${m.users[name]?.groups.join(' ') ?? ''}\n` }) },
  hostname: { manual: { about: 'имя сервера', flags: { '-I': 'его адреса' } }, run: ({ m, args }) => ({ out: `${args[0] === '-I' ? m.ip : m.host}\n` }) },
  date,
  history: { builtin: true, manual: { about: 'что набирали раньше' }, run: ({ m }) => ({ out: m.history.map((line, index) => `${String(index + 1).padStart(5)}  ${line}\n`).join('') }) },
  clear: { manual: { about: 'очищает экран' }, run: () => ({ clear: true }) },
  env: { manual: { about: 'какие переменные видят программы' }, run: ({ env }) => ({ out: Object.entries(env).map(([name, value]) => `${name}=${value}\n`).join('') }) },
  printenv: { manual: { about: 'значение переменной, которую видят программы', args: ['какой'] }, run: ({ env, args: [name] }) => (name ? (env[name] === undefined ? { code: 1 } : { out: `${env[name]}\n` }) : { out: Object.entries(env).map(([key, value]) => `${key}=${value}\n`).join('') }) },
  export: exportCommand,
  unset: { builtin: true, manual: { about: 'забывает переменную', args: ['какую'] }, run: ({ m, args }) => ({ m: { ...m, vars: Object.fromEntries(Object.entries(m.vars).filter(([name]) => !args.includes(name))), exported: m.exported.filter((name) => !args.includes(name)) } }) },
  which: {
    manual: { about: 'где лежит программа', args: ['какая'] },
    run: ({ m, args }) => {
      const found = args.flatMap((name) => {
        const command = COMMANDS[name]
        if (command && !command.builtin && (!command.pkg || m.packages[command.pkg])) return [`/usr/bin/${name}\n`]
        return exists(m, `/usr/local/bin/${name}`) ? [`/usr/local/bin/${name}\n`] : []
      })
      return { out: found.join(''), code: found.length === args.length ? 0 : 1 }
    },
  },
  bash,
  sh: bash,
  exit,
  logout: exit,
  sleep,
  true: quiet(0, 'ничего не делает и всегда говорит «вышло»'),
  false: quiet(1, 'ничего не делает и всегда говорит «не вышло»'),
  test: { builtin: true, manual: { about: 'проверяет условие: есть ли файл, равны ли слова', flags: { '-f': 'это файл', '-d': 'это папка', '-e': 'это существует' }, args: ['что проверить'] }, run: test },
  '[': { builtin: true, manual: { about: 'то же, что test' }, run: test },
}
