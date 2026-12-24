import { finishEdit } from '@/core/git/run'
import type { Manual, RunResult } from '@/shared/bench/types'
import { plain } from '@/shared/bench/ansi'
import { tokenize, type Op, type Word } from '@/shared/bench/tokens'
import { cannotOpen, cannotRun, LIVE, noSpace, notFound, syntaxError, unclosed, type Voice } from './complaints'
import { crontabOwner, saveCrontab } from './cron'
import { tick } from './docker/engine'
import { expandWord, SHELL_PID, UnboundError, type Scope } from './expand'
import { absolute, allowed, exists, find, FS_TEXT, homeOf, isError, readFile, textOf, writeFile } from './fs'
import { parse, type Stage } from './parse'
import type { Command, CommandFile, Ctx, Machine, Result } from './types'

/**
 * Учебная оболочка: разбирает строку так же, как bash, и запускает команды из папки commands.
 * Не умеет if, for, while и функции: скрипт выполняется строка за строкой.
 */
const FILES = import.meta.glob<CommandFile>(['./commands/*.ts', './docker/commands.ts', '!./**/*.test.ts'], { eager: true })

export const TOPICS = Object.values(FILES).filter((file) => file.commands)
export const COMMANDS: Record<string, Command> = Object.assign({}, ...TOPICS.map((file) => file.commands))
export const MANUALS: Record<string, Manual> = Object.fromEntries(Object.entries(COMMANDS).map(([name, command]) => [name, command.manual]))

const BIN = /^\/(usr\/)?(local\/)?s?bin\//

/** Что накопилось, пока строка или скрипт выполняются. */
interface Run {
  m: Machine
  /** Всё, что видно на экране, по порядку. */
  screen: string
  code: number
  clear?: true
  edit?: Result['edit']
  /** exit внутри скрипта. */
  stopped?: true
}

interface Shell extends Voice {
  user: string
  params: string[]
  strict: { e: boolean; u: boolean; pipefail: boolean }
  /** Ответ идёт на экран, а не в $(…). */
  tty: boolean
  depth: number
}

/** Что достаётся программе от оболочки: переменные, ввод и место, куда смотрит её ответ. */
type Io = { env: Record<string, string> } & Pick<Ctx, 'stdin' | 'tty' | 'errTty' | 'background'>

const RELAXED = { e: false, u: false, pipefail: false }

const scopeOf = (m: Machine, shell: Shell): Scope => ({
  m,
  user: shell.user,
  params: shell.params,
  strict: shell.strict.u,
  capture: (line) => plain(execute(m, line, { ...shell, tty: false, depth: shell.depth + 1 }).screen),
})

const envOf = (m: Machine, user: string, extra: Record<string, string>): Record<string, string> => ({
  PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
  HOME: homeOf(m, user),
  // У заданий cron своё имя лежит только в LOGNAME.
  ...(!m.exported.includes('LOGNAME') && { USER: user }),
  SHELL: '/bin/bash',
  LANG: 'C.UTF-8',
  PWD: m.cwd,
  ...Object.fromEntries(m.exported.flatMap((name) => (m.vars[name] === undefined ? [] : [[name, m.vars[name]]]))),
  ...extra,
})

/** Скрипт: файл с правом x или то, что отдали bash. */
export function runScript(m: Machine, text: string, params: string[], user: string, depth: number, tty = true): Result {
  const name = params[0] ?? 'bash'
  const sh = /^#!\s*\/bin\/sh\b/.test(text)
  const shell: Shell = { user, params, who: name, sh, strict: { ...RELAXED }, tty, depth: depth + 1 }
  if (depth > 8) return { err: `${name}: слишком глубоко: скрипт запускает сам себя\n`, code: 1 }
  // Скрипт - отдельная программа: из переменных сеанса он видит только отданные через export.
  const vars = Object.fromEntries(Object.entries(m.vars).filter(([key]) => m.exported.includes(key)))
  const run: Run = { m: { ...m, vars }, screen: '', code: 0 }
  // Строка с «\» на конце продолжается на следующей.
  const lines = text.replaceAll('\\\n', ' ').split('\n')
  for (const [index, raw] of lines.entries()) {
    const line = raw.replace(/\r$/, '').trim()
    if (!line || line.startsWith('#')) continue
    if (/^(if|for|while|case|function|until|select)\b|^\w+\s*\(\)/.test(line)) {
      run.screen += `тренажёр: строка ${index + 1}: условия, циклы и функции учебная оболочка не выполняет\n`
      run.code = 2
      break
    }
    const flags = /^set\s+-(\S+)(?:\s+(\S+))?/.exec(line)
    if (flags) {
      const [, letters = '', option = ''] = flags
      if (sh && option === 'pipefail') {
        run.screen += `${name}: ${index + 1}: set: Illegal option -o pipefail\n`
        run.code = 2
        break
      }
      if (letters.includes('e')) shell.strict.e = true
      if (letters.includes('u')) shell.strict.u = true
      if (option === 'pipefail') shell.strict.pipefail = true
      continue
    }
    shell.who = `${name}: ${sh ? '' : 'line '}${index + 1}`
    const step = execute(run.m, line, shell)
    run.m = step.m
    run.screen += step.screen
    run.code = step.code
    if (step.stopped || (shell.strict.e && step.code !== 0)) break
  }
  // Переменные скрипта живут только в нём.
  return { out: run.screen, code: run.code, m: { ...run.m, vars: m.vars, exported: m.exported, cwd: m.cwd, oldCwd: m.oldCwd } }
}

function runCommand(m: Machine, words: string[], shell: Shell, io: Io): Result {
  const [name = '', ...args] = words
  const { user } = shell

  if (/^(for|if|while|until|case|select|function|time)$/.test(name)) return { err: `тренажёр: ${name} — слово самой оболочки. Циклов, условий и замера времени здесь нет\n`, code: 2 }
  if (name === 'sudo') return runSudo(m, args, shell, io)

  const base = BIN.test(name) ? name.replace(BIN, '') : name
  const command = COMMANDS[base]
  if (command && !(name.includes('/') && base === name)) {
    if (command.pkg && !m.packages[command.pkg]) return name.includes('/') ? cannotRun(shell, name, 'ENOENT') : notFound(name, shell, command.pkg)
    return command.run({ ...io, m, name: base, args, user, env: envOf(m, user, io.env) })
  }

  const path = name.includes('/') ? name : ['/usr/local/bin', '/usr/local/sbin'].map((dir) => `${dir}/${name}`).find((at) => exists(m, at))
  if (!path) return notFound(name, shell)
  const found = find(m, path, user)
  if (isError(found)) return cannotRun(shell, name, found)
  if (found.node.kind === 'dir') return cannotRun(shell, name, 'EISDIR')
  if (!allowed(m, user, found.node, 'x')) return cannotRun(shell, name, 'EACCES')
  const text = textOf(m, found.path)
  const [first = ''] = text.split('\n')
  // Файл из Windows: в первой строке после bash стоит невидимый знак возврата каретки.
  if (first.startsWith('#!') && first.endsWith('\r')) return shell.sh ? cannotRun(shell, name, 'ENOENT') : { err: `${shell.who}: ${name}: cannot execute: required file not found\n`, code: 127 }
  if (first.startsWith('#!') && !/\b(bash|sh)\b/.test(first)) {
    const interpreter = first.slice(2).trim().split(/[\s/]+/).at(-1) ?? ''
    return runCommand(m, [interpreter, found.path, ...args], shell, io)
  }
  const result = runScript({ ...m, vars: { ...m.vars, ...io.env }, exported: [...m.exported, ...Object.keys(io.env)] }, text, [name, ...args], user, shell.depth, io.tty)
  return result.m ? { ...result, m: { ...result.m, vars: m.vars, exported: m.exported } } : result
}

function runSudo(m: Machine, args: string[], shell: Shell, io: Io): Result {
  let user = 'root'
  let words = args
  while (words[0]?.startsWith('-')) {
    if (words[0] === '-u') {
      user = words[1] ?? 'root'
      words = words.slice(2)
    } else if (words[0] === '-i' || words[0] === '-s') return { m: { ...m, user: 'root', cwd: words[0] === '-i' ? '/root' : m.cwd, vars: { ...m.vars, SUDO_USER: m.user } } }
    else return { err: `тренажёр: sudo здесь знает только -u и -i\n`, code: 1 }
  }
  if (shell.user !== 'root' && !m.users[shell.user]?.sudo) return { err: `${shell.user} is not in the sudoers file.\n`, code: 1 }
  if (!m.users[user]) return { err: `sudo: unknown user ${user}\nsudo: error initializing audit plugin sudoers_audit\n`, code: 1 }
  if (words.length === 0) return { err: 'usage: sudo -h | -K | -k | -V\nusage: sudo [-u user] [command [arg ...]]\n', code: 1 }
  const env: Record<string, string> = { ...io.env }
  while (/^[A-Za-z_]\w*=/.test(words[0] ?? '')) {
    const [name = '', ...value] = words[0]!.split('=')
    env[name] = value.join('=')
    words = words.slice(1)
  }
  if (words[0] === 'su' || (words[0] === 'bash' && words.length === 1)) return { m: { ...m, user: 'root', vars: { ...m.vars, SUDO_USER: m.user } } }
  if (COMMANDS[words[0]!]?.builtin) return { err: `sudo: ${words[0]}: command not found\n`, code: 1 }
  const result = runCommand(m, words, { ...shell, user, who: 'sudo', sh: false }, { ...io, env })
  return result.code === 127 && !result.m ? { err: `sudo: ${words[0]}: command not found\n`, code: 1 } : result
}

/** Сколько программ сейчас запустили друг друга: скрипт может через nohup позвать сам себя. */
let nested = 0

/** Запустить другую программу изнутри команды: xargs, nohup. Окружение и ввод у неё те же, если не сказано иначе. */
export function callProgram(ctx: Ctx, words: string[], io: Partial<Io> = {}): Result {
  if (nested > 8) return { err: `тренажёр: ${words[0]} запускает сам себя, дальше не идём\n`, code: 1 }
  nested++
  try {
    return runCommand(ctx.m, words, { user: ctx.user, params: [], who: ctx.name, strict: RELAXED, tty: false, depth: 1 }, { env: ctx.env, stdin: ctx.stdin, tty: ctx.tty, background: ctx.background, ...io })
  } finally {
    nested--
  }
}

/** Строка от чужого имени и в чужом окружении: так её запускают cron и systemd. Сеанс ученика при этом не меняется. */
export function runApart(m: Machine, line: string, { user, env, stdin = null, cwd = homeOf(m, user) }: { user: string; env: Record<string, string>; stdin?: string | null; cwd?: string }): { m: Machine; out: string; code: number } {
  const sh = !env.SHELL?.endsWith('bash')
  const own: Machine = { ...m, user, cwd, vars: env, exported: Object.keys(env), last: 0 }
  const run = execute(own, line, { user, params: ['sh'], who: sh ? '/bin/sh: 1' : '/bin/bash: line 1', sh, strict: RELAXED, tty: false, depth: 1 }, stdin)
  const { oldCwd, vars, exported, last, history } = m
  return { m: { ...run.m, user: m.user, cwd: m.cwd, oldCwd, vars, exported, last, history }, out: plain(run.screen), code: run.code }
}

/** Фоновые задачи терминала по порядку: %1, %2. */
export const jobsOf = (m: Machine) => m.procs.filter((proc) => proc.ppid === SHELL_PID)

/** Что bash говорит о фоновой задаче: номер и процесс сразу, а если она уже закончилась, то и чем. */
function announce(before: Machine, step: Run, text: string): Run {
  const number = jobsOf(before).length + 1
  const proc = jobsOf(step.m).find((item) => item.pid >= before.nextPid)
  if (proc) return { ...step, screen: `[${number}] ${proc.pid}\n${step.screen}`, code: 0 }
  const end = step.code === 0 ? 'Done' : `Exit ${step.code}`
  return { ...step, m: { ...step.m, nextPid: step.m.nextPid + 1 }, screen: `[${number}] ${before.nextPid}\n${step.screen}[${number}]+  ${end.padEnd(24)}${text}\n`, code: 0 }
}

/** Одна строка: конвейеры через «&&», «||» и «;». */
function execute(start: Machine, line: string, shell: Shell, input: string | null = null): Run {
  const run: Run = { m: start, screen: '', code: start.last }
  const { tokens, error } = tokenize(line)
  if (error) return { ...run, screen: unclosed(shell, error), code: 2 }
  const lines = parse(tokens)
  if ('bad' in lines) return { ...run, screen: syntaxError(shell, lines.bad), code: 2 }
  for (const { stages, when, background, text } of lines) {
    if ((when === '&&' && run.code !== 0) || (when === '||' && run.code === 0)) continue
    const result = pipeline(run.m, stages, shell, input, background)
    const step = background && shell.who === LIVE && shell.tty ? announce(run.m, result, text) : result
    run.m = { ...step.m, last: step.code }
    run.screen = step.clear ? '' : run.screen + step.screen
    run.code = step.code
    run.clear ??= step.clear
    run.edit = step.edit ?? run.edit
    if (step.stopped) return { ...run, stopped: true }
    if (shell.strict.e && step.code !== 0 && when !== '||') break
  }
  return run
}

function pipeline(start: Machine, stages: Stage[], shell: Shell, stdin: string | null, background: boolean): Run {
  const run: Run = { m: start, screen: '', code: 0 }
  let input = stdin
  let failed = 0
  for (const [index, stage] of stages.entries()) {
    const last = index === stages.length - 1
    let words: string[]
    let targets: { op: Op['text']; path: string }[]
    const env: Record<string, string> = {}
    try {
      const scope = scopeOf(run.m, shell)
      const rest = [...stage.words]
      // Присваивания перед командой: A=1 B=2 команда.
      while (rest[0] && /^[A-Za-z_]\w*=/.test(rest[0].raw)) {
        const word = rest.shift()!
        const cut = word.raw.indexOf('=')
        const [first, ...more] = word.pieces
        const value: Word = { kind: 'word', raw: word.raw.slice(cut + 1), pieces: [{ ...first!, text: first!.text.slice(cut + 1) }, ...more] }
        env[word.raw.slice(0, cut)] = expandWord(value, scope).join(' ')
      }
      words = rest.flatMap((word) => expandWord(word, scope))
      targets = stage.redirects.map(({ op, target }) => ({ op, path: target ? (expandWord(target, scope)[0] ?? '') : '' }))
    } catch (error) {
      if (!(error instanceof UnboundError)) throw error
      return { ...run, screen: `${run.screen}${shell.who}: ${error.message}\n`, code: 1, stopped: true }
    }
    if (words.length === 0 && targets.length === 0) {
      run.m = { ...run.m, vars: { ...run.m.vars, ...env } }
      continue
    }
    if (words[0] === 'exit' && shell.depth > 0) return { ...run, code: Number(words[1] ?? run.code) || 0, stopped: true }

    // Файлы после стрелок открывает сама оболочка, от имени человека: поэтому sudo echo > файл не помогает.
    const source = targets.find(({ op }) => op === '<')
    if (source) {
      const file = readFile(run.m, source.path, shell.user)
      if (isError(file)) return { ...run, screen: run.screen + cannotOpen(shell, source.path, file, true), code: 1 }
      input = file.text
    }
    const outTo = targets.find(({ op }) => op === '>' || op === '>>' || op === '&>')
    const errTo = targets.find(({ op }) => op === '2>' || op === '2>>') ?? (outTo?.op === '&>' ? outTo : undefined)
    const joined = targets.some(({ op }) => op === '2>&1')
    let blocked: string | null = null
    for (const { op, path } of targets) {
      if (op === '<' || op === '2>&1' || path === '/dev/null') continue
      const opened = writeFile(run.m, path, '', shell.user, op === '>>' || op === '2>>')
      if (isError(opened)) blocked ??= cannotOpen(shell, path, opened, false)
      else run.m = opened
    }
    if (blocked) return { ...run, screen: run.screen + blocked, code: 1 }

    const io: Io = { env, stdin: input, tty: shell.tty && last && !outTo, errTty: shell.tty && !errTo && !(joined && (outTo || !last)), ...(background && { background: true as const }) }
    const result: Result = words.length === 0 ? {} : runCommand(run.m, words, shell, io)
    run.m = result.m ?? run.m
    run.clear ??= result.clear
    run.edit = result.edit ?? run.edit
    let out = result.out ?? ''
    let err = result.err ?? ''
    let code = result.code ?? 0
    if (joined && (outTo || !last)) {
      out = err + out
      err = ''
    }
    const send = (text: string, to: { op: Op['text']; path: string }) => {
      if (to.path === '/dev/null' || !text) return
      const written = writeFile(run.m, to.path, plain(text), shell.user, true)
      if (!isError(written)) run.m = written
      else {
        // Имя самой программы: без sudo и его ключей.
        const name = words.find((word, at) => word !== 'sudo' && !word.startsWith('-') && words[at - 1] !== '-u') ?? 'sudo'
        run.screen += noSpace(name, shell, COMMANDS[name])
        code = 1
      }
    }
    if (errTo) send(err, errTo)
    else run.screen += err
    if (outTo) send(out, outTo)
    else if (last) run.screen += out
    input = plain(out)
    if (code !== 0) failed = code
    run.code = last && shell.strict.pipefail && code === 0 ? failed : code
  }
  return run
}

/** Время идёт и между командами: ученик читает ответ. */
const THINK = 4_000

/** Строка, набранная в терминале. */
export function runLine(m: Machine, line: string): RunResult<Machine> {
  // !! - прошлая команда: чаще всего её повторяют с sudo.
  const typed = line.includes('!!') ? line.replaceAll('!!', m.history.at(-1) ?? '') : line
  const now = m.now + THINK
  const start: Machine = { ...m, now, procs: m.procs.filter((proc) => !proc.until || proc.until > now), history: [...m.history, typed].slice(-200) }
  const run = execute(start, typed, { user: m.user, params: [LIVE], who: LIVE, strict: { ...RELAXED }, tty: true, depth: 0 })
  // Контейнеры живут и между командами docker: после reboot их сразу видно в ps, ss и free.
  return { state: tick({ ...run.m, last: run.code }), out: (typed === line ? '' : `${typed}\n`) + run.screen, code: run.code, clear: run.clear, edit: run.edit }
}

/** Записать файл из редактора: от имени того, кто открыл. */
export function saveText(m: Machine, path: string, text: string, user = m.user): RunResult<Machine> {
  const later: Machine = { ...m, now: m.now + THINK * 5 }
  const owner = crontabOwner(path)
  if (owner && (user === owner || user === 'root')) return saveCrontab(later, owner, path, text)
  const next = writeFile(later, path, text, user)
  if (isError(next)) return { state: m, out: `[ Error writing ${path}: ${FS_TEXT[next]} ]`, code: 1 }
  // Это была подпись к коммиту: git ждал её и теперь закончит.
  const done = finishEdit(next, path, user)
  return { state: done?.m ?? next, out: `${done?.err ?? ''}${done?.out ?? ''}`, code: done?.code ?? 0 }
}

export { absolute }
