import { isResult, notHere, parseArgs } from '../args'
import { SHELL_PID } from '../expand'
import { absolute, exists, FS_TEXT, isError, patchNode, readFile, writeFile } from '../fs'
import { programFor } from '../programs'
import { servingAt } from '../programs/python'
import { callProgram, jobsOf } from '../run'
import type { Command, Proc } from '../types'

export const topic = 'Python и работа в фоне'

const HELD = 'программа заняла терминал, и её остановили через Ctrl+C. Чтобы она осталась работать: nohup … > app.log 2>&1 &. А насовсем программу отдают службе'

const python: Command = {
  manual: {
    about: 'выполняет программу на Python',
    flags: { '--version': 'какая версия', '-V': 'какая версия', '-m': 'запустить готовую часть Python: http.server раздаёт файлы этой папки', '-c': 'выполнить строку кода', '--bind': 'на каком адресе слушать' },
    takes: ['-m', '-c', '--bind'],
    args: ['какой файл или порт'],
  },
  run: ({ m, args, user, env, tty, background }) => {
    if (args[0] === '--version' || args[0] === '-V') return { out: 'Python 3.12.3\n' }
    if (args.length === 0) return notHere('живой Python ждал бы строк с клавиатуры. Здесь он запускает программы магазина: python3 app.py')
    const command = ['python3', ...args].join(' ')
    const program = programFor(command)
    if (!program) {
      const file = args.find((word) => !word.startsWith('-'))
      if (args[0]!.startsWith('-') || !file) return notHere('сам код Python здесь не выполняется: сервер знает app.py, worker.py и python3 -m http.server')
      const read = readFile(m, file, user)
      if (isError(read)) return { err: `python3: can't open file '${absolute(m, file)}': [Errno ${read === 'EACCES' ? 13 : 2}] ${FS_TEXT[read]}\n`, code: 2 }
      return notHere(`${file} на месте, но чужой код учебный сервер не выполняет: он знает только app.py и worker.py`)
    }
    const started = program.start(m, { user, env, cwd: m.cwd, command })
    const log = started.log.map((line) => `${line.replace(/^\/usr\/bin\/python3:/, 'python3:')}\n`).join('')
    if (!started.ok) return { err: log, code: parseInt(started.status ?? '1', 10) || 1 }
    const { ip, port } = servingAt(command)
    const serving = args[0] === '-m'
    const said = serving && tty ? `Serving HTTP on ${ip} port ${port} (http://${ip}:${port}/) ...\n` : log
    if (!background) return { out: `${said}^C\n${serving ? 'Keyboard interrupt received, exiting.\n' : ''}тренажёр: ${HELD}\n`, code: 130 }
    const proc: Proc = { pid: m.nextPid, ppid: SHELL_PID, user, command, cpu: started.cpu ?? 0, mem: started.mem ?? 12, started: m.now, stat: 'S', ports: started.ports ?? [], ...(started.running && { running: started.running }) }
    return { m: { ...m, nextPid: proc.pid + 1, procs: [...m.procs, proc] }, out: said }
  },
}

const nohup: Command = {
  manual: { about: 'запускает программу так, чтобы она не закрылась вместе с терминалом', args: ['какую программу', 'её ключи и слова'] },
  run: (ctx) => {
    const { args, tty, errTty, user } = ctx
    if (args.length === 0) return { err: "nohup: missing operand\nTry 'nohup --help' for more information.\n", code: 125 }
    const inner = callProgram(ctx, args, { tty: false })
    if (inner.code === 127 && !inner.m) return { err: `nohup: failed to run command '${args[0]}': No such file or directory\n`, code: 127 }
    if (inner.code === 130) return notHere('без знака & на конце программа держала бы терминал, пока не закончится: nohup … &')
    const said = (inner.err ?? '') + (inner.out ?? '')
    if (!tty) return errTty ? { ...inner, err: 'nohup: ignoring input and redirecting stderr to stdout\n', out: said } : { ...inner, err: `nohup: ignoring input\n${inner.err ?? ''}` }
    // Ответ никуда не направили: nohup складывает его в файл рядом.
    const m = inner.m ?? ctx.m
    const written = writeFile(m, 'nohup.out', said, user, true)
    if (isError(written)) return { err: `nohup: failed to open 'nohup.out': ${FS_TEXT[written]}\n`, code: 125 }
    return { m: exists(m, 'nohup.out') ? written : patchNode(written, absolute(m, 'nohup.out'), { mode: 0o600 }), err: "nohup: ignoring input and appending output to 'nohup.out'\n", code: inner.code }
  },
}

const jobs: Command = {
  builtin: true,
  manual: { about: 'что этот терминал оставил работать в фоне', flags: { '-l': 'вместе с номерами процессов' } },
  run: (ctx) => {
    const opts = parseArgs(ctx, jobs.manual)
    if (isResult(opts)) return opts
    const list = jobsOf(ctx.m)
    return { out: list.map((proc, index) => `[${index + 1}]${index === list.length - 1 ? '+' : index === list.length - 2 ? '-' : ' '}  ${opts.has('-l') ? `${proc.pid} ` : ''}${'Running'.padEnd(24)}${proc.command} &\n`).join('') }
  },
}

export const commands: Record<string, Command> = { python3: python, nohup, jobs }
