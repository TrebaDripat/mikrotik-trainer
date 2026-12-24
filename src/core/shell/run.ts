import type { Manual, RunResult } from '@/shared/bench/types'
import { plain } from '@/shared/bench/ansi'
import { tokenize, type Op, type Token, type Word } from '@/shared/bench/tokens'
import { completePath, expandWord, UnboundError, type Scope } from './expand'
import { absolute, allowed, exists, find, FS_TEXT, homeOf, isError, readFile, textOf, writeFile } from './fs'
import type { Command, CommandFile, Machine, Result } from './types'

/**
 * Учебная оболочка: разбирает строку так же, как bash, и запускает команды из папки commands.
 * Не умеет if, for, while и функции: скрипт выполняется строка за строкой.
 */
const FILES = import.meta.glob<CommandFile>(['./commands/*.ts', './docker/commands.ts', '!./**/*.test.ts'], { eager: true })

export const TOPICS = Object.values(FILES).filter((file) => file.commands)
export const COMMANDS: Record<string, Command> = Object.assign({}, ...TOPICS.map((file) => file.commands))
export const MANUALS: Record<string, Manual> = Object.fromEntries(Object.entries(COMMANDS).map(([name, command]) => [name, command.manual]))

/** Команды, которых на сервере нет, а Ubuntu знает, из какого они пакета. */
const FROM_PACKAGE: Record<string, string> = { nginx: 'nginx', docker: 'docker.io', tree: 'tree', htop: 'htop', jq: 'jq', dig: 'bind9-dnsutils', ansible: 'ansible-core', lsof: 'lsof', certbot: 'certbot' }

const BIN = /^\/(usr\/)?(local\/)?s?bin\//

interface Stage {
  words: Word[]
  redirects: { op: Op['text']; target: Word | null }[]
}
interface Pipeline {
  stages: Stage[]
  when: '&&' | '||' | ';'
}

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

interface Shell {
  user: string
  params: string[]
  /** Имя скрипта для ошибок; у живой оболочки - «-bash». */
  who: string
  strict: { e: boolean; u: boolean; pipefail: boolean }
  /** Ответ идёт на экран, а не в $(…). */
  tty: boolean
  depth: number
}

const syntaxError = (text: string): string => `-bash: syntax error near unexpected token \`${text}'\n`

function parse(tokens: Token[]): Pipeline[] | string {
  const lines: Pipeline[] = []
  let when: Pipeline['when'] = ';'
  let stages: Stage[] = []
  let stage: Stage = { words: [], redirects: [] }
  const endStage = () => {
    if (stage.words.length === 0 && stage.redirects.length === 0) return false
    stages.push(stage)
    stage = { words: [], redirects: [] }
    return true
  }
  for (let at = 0; at < tokens.length; at++) {
    const token = tokens[at]!
    if (token.kind === 'word') {
      stage.words.push(token)
      continue
    }
    const { text } = token
    if (text === '2>&1') stage.redirects.push({ op: text, target: null })
    else if (text === '|') {
      if (!endStage()) return syntaxError('|')
    } else if (text === '&&' || text === '||' || text === ';' || text === '&') {
      if (!endStage()) return syntaxError(text)
      lines.push({ stages, when })
      stages = []
      when = text === '&' ? ';' : text
    } else {
      const target = tokens[++at]
      if (target?.kind !== 'word') return syntaxError(target?.text ?? 'newline')
      stage.redirects.push({ op: text, target })
    }
  }
  if (endStage()) lines.push({ stages, when })
  else if (stages.length > 0 || when === '&&' || when === '||') return syntaxError('newline')
  return lines
}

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
  USER: user,
  SHELL: '/bin/bash',
  LANG: 'C.UTF-8',
  PWD: m.cwd,
  ...Object.fromEntries(m.exported.flatMap((name) => (m.vars[name] === undefined ? [] : [[name, m.vars[name]]]))),
  ...extra,
})

const notFound = (name: string): Result => {
  const pkg = FROM_PACKAGE[name]
  return pkg ? { err: `Command '${name}' not found, but can be installed with:\nsudo apt install ${pkg}\n`, code: 127 } : { err: `${name}: command not found\n`, code: 127 }
}

/** Скрипт: файл с правом x или то, что отдали bash. */
export function runScript(m: Machine, text: string, params: string[], user: string, depth: number, tty = true): Result {
  const name = params[0] ?? 'bash'
  const shell: Shell = { user, params, who: name, strict: { e: false, u: false, pipefail: false }, tty, depth: depth + 1 }
  if (depth > 8) return { err: `${name}: слишком глубоко: скрипт запускает сам себя\n`, code: 1 }
  const vars = m.vars
  const run: Run = { m, screen: '', code: 0 }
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
      if (letters.includes('e')) shell.strict.e = true
      if (letters.includes('u')) shell.strict.u = true
      if (option === 'pipefail') shell.strict.pipefail = true
      continue
    }
    shell.who = `${name}: line ${index + 1}`
    const step = execute(run.m, line, shell)
    run.m = step.m
    run.screen += step.screen
    run.code = step.code
    if (step.stopped || (shell.strict.e && step.code !== 0)) break
  }
  // Переменные скрипта живут только в нём.
  return { out: run.screen, code: run.code, m: { ...run.m, vars, cwd: m.cwd, oldCwd: m.oldCwd } }
}

function runCommand(m: Machine, words: string[], shell: Shell, env: Record<string, string>, stdin: string | null, tty: boolean): Result {
  const [name = '', ...args] = words
  const { user } = shell

  if (name === 'sudo') return runSudo(m, args, shell, env, stdin, tty)

  const base = BIN.test(name) ? name.replace(BIN, '') : name
  const command = COMMANDS[base]
  if (command && !(name.includes('/') && base === name)) {
    if (command.pkg && !m.packages[command.pkg]) return name.includes('/') ? { err: `${shell.who}: ${name}: ${FS_TEXT.ENOENT}\n`, code: 127 } : notFound(name)
    return command.run({ m, name: base, args, user, env: envOf(m, user, env), stdin, tty })
  }

  const path = name.includes('/') ? name : ['/usr/local/bin', '/usr/local/sbin'].map((dir) => `${dir}/${name}`).find((at) => exists(m, at))
  if (!path) return notFound(name)
  const found = find(m, path, user)
  if (isError(found)) return { err: `${shell.who}: ${name}: ${FS_TEXT[found]}\n`, code: found === 'EACCES' ? 126 : 127 }
  if (found.node.kind === 'dir') return { err: `${shell.who}: ${name}: ${FS_TEXT.EISDIR}\n`, code: 126 }
  if (!allowed(m, user, found.node, 'x')) return { err: `${shell.who}: ${name}: ${FS_TEXT.EACCES}\n`, code: 126 }
  const text = textOf(m, found.path)
  const [first = ''] = text.split('\n')
  // Файл из Windows: в первой строке после bash стоит невидимый знак возврата каретки.
  if (first.startsWith('#!') && first.endsWith('\r')) return { err: `${shell.who}: ${name}: cannot execute: required file not found\n`, code: 127 }
  if (first.startsWith('#!') && !/\b(bash|sh)\b/.test(first)) {
    const interpreter = first.slice(2).trim().split(/[\s/]+/).at(-1) ?? ''
    return runCommand(m, [interpreter, found.path, ...args], shell, env, stdin, tty)
  }
  return runScript({ ...m, vars: { ...m.vars, ...env } }, text, [name, ...args], user, shell.depth, tty)
}

function runSudo(m: Machine, args: string[], shell: Shell, env: Record<string, string>, stdin: string | null, tty: boolean): Result {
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
  const extra: Record<string, string> = { ...env }
  while (/^[A-Za-z_]\w*=/.test(words[0] ?? '')) {
    const [name = '', ...value] = words[0]!.split('=')
    extra[name] = value.join('=')
    words = words.slice(1)
  }
  if (words[0] === 'su' || words[0] === 'bash' && words.length === 1) return { m: { ...m, user: 'root', vars: { ...m.vars, SUDO_USER: m.user } } }
  if (COMMANDS[words[0]!]?.builtin) return { err: `sudo: ${words[0]}: command not found\n`, code: 1 }
  const result = runCommand(m, words, { ...shell, user, who: 'sudo' }, extra, stdin, tty)
  return result.code === 127 && !result.m ? { err: `sudo: ${words[0]}: command not found\n`, code: 1 } : result
}

/** Одна строка: конвейеры через «&&», «||» и «;». */
function execute(start: Machine, line: string, shell: Shell): Run {
  const run: Run = { m: start, screen: '', code: start.last }
  const { tokens, error } = tokenize(line)
  if (error) return { ...run, screen: `-bash: unexpected EOF while looking for matching \`${error === '(' ? ')' : error}'\n`, code: 2 }
  const lines = parse(tokens)
  if (typeof lines === 'string') return { ...run, screen: lines, code: 2 }
  for (const { stages, when } of lines) {
    if ((when === '&&' && run.code !== 0) || (when === '||' && run.code === 0)) continue
    const step = pipeline(run.m, stages, shell)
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

function pipeline(start: Machine, stages: Stage[], shell: Shell): Run {
  const run: Run = { m: start, screen: '', code: 0 }
  let input: string | null = null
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
      if (isError(file)) return { ...run, screen: `${run.screen}${shell.who}: ${source.path}: ${FS_TEXT[file]}\n`, code: 1 }
      input = file.text
    }
    const outTo = targets.find(({ op }) => op === '>' || op === '>>' || op === '&>')
    const errTo = targets.find(({ op }) => op === '2>' || op === '2>>') ?? (outTo?.op === '&>' ? outTo : undefined)
    const joined = targets.some(({ op }) => op === '2>&1')
    let blocked: string | null = null
    for (const { op, path } of targets) {
      if (op === '<' || op === '2>&1' || path === '/dev/null') continue
      const opened = writeFile(run.m, path, '', shell.user, op === '>>' || op === '2>>')
      if (isError(opened)) blocked = `${shell.who}: ${path}: ${FS_TEXT[opened]}\n`
      else run.m = opened
    }
    if (blocked) return { ...run, screen: run.screen + blocked, code: 1 }

    const result: Result = words.length === 0 ? {} : runCommand(run.m, words, shell, env, input, shell.tty && last && !outTo)
    run.m = result.m ?? run.m
    run.clear ??= result.clear
    run.edit = result.edit ?? run.edit
    let out = result.out ?? ''
    let err = result.err ?? ''
    const code = result.code ?? 0
    if (joined && (outTo || !last)) {
      out = err + out
      err = ''
    }
    const send = (text: string, to: { op: Op['text']; path: string }) => {
      if (to.path === '/dev/null' || !text) return
      const written = writeFile(run.m, to.path, plain(text), shell.user, true)
      if (isError(written)) run.screen += `${words[0]}: write error: ${FS_TEXT[written]}\n`
      else run.m = written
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
  const start: Machine = { ...m, now: m.now + THINK, history: [...m.history, typed].slice(-200) }
  const run = execute(start, typed, { user: m.user, params: ['-bash'], who: '-bash', strict: { e: false, u: false, pipefail: false }, tty: true, depth: 0 })
  return { state: { ...run.m, last: run.code }, out: (typed === line ? '' : `${typed}\n`) + run.screen, code: run.code, clear: run.clear, edit: run.edit }
}

/** Продолжения последнего слова для клавиши Tab. */
export function completeLine(m: Machine, line: string): string[] {
  const segment = line.split(/\||&&|;/).at(-1)!.trimStart()
  const words = segment.split(/\s+/)
  const last = words.at(-1) ?? ''
  const before = words.slice(0, -1).filter((word) => word !== 'sudo')
  if (before.length === 0) {
    const names = Object.entries(COMMANDS).filter(([, command]) => !command.pkg || m.packages[command.pkg]).map(([name]) => name)
    return last.includes('/') ? completePath(m, last, m.user) : [...names, 'sudo'].filter((name) => name.startsWith(last)).sort()
  }
  const command = COMMANDS[before[0]!]
  const known = [...(before.length === 1 ? Object.keys(command?.manual.sub ?? {}) : []), ...(command?.complete?.(m, before.slice(1)) ?? [])]
  const fitting = [...new Set(known)].filter((word) => word.startsWith(last)).sort()
  return fitting.length > 0 && last !== '' ? fitting : known.length > 0 && last === '' ? fitting : completePath(m, last, m.user)
}

/** deploy@shop-1:~$ */
export function promptOf(m: Machine): string {
  const home = homeOf(m)
  const where = m.cwd === home ? '~' : m.cwd.startsWith(`${home}/`) ? `~${m.cwd.slice(home.length)}` : m.cwd
  return `${m.user}@${m.host}:${where}${m.user === 'root' ? '#' : '$'}`
}

/** Записать файл из редактора: от имени того, кто открыл. */
export function saveText(m: Machine, path: string, text: string, user = m.user): RunResult<Machine> {
  const next = writeFile({ ...m, now: m.now + THINK * 5 }, path, text, user)
  return isError(next) ? { state: m, out: `[ Error writing ${path}: ${FS_TEXT[next]} ]`, code: 1 } : { state: next, out: '', code: 0 }
}

export { absolute }
