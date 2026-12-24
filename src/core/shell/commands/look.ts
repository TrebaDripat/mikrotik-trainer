import { blue, green } from '@/shared/bench/ansi'
import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import { clock, parts, table, two } from '../format'
import { allowed, childrenOf, find, isError, join } from '../fs'
import type { Command, Ctx, FsNode, Machine, Proc } from '../types'
import { SERVICES } from './names'

export const topic = 'Кто что держит'

// ---------- lsof ----------

const lsofManual: Manual = {
  about: 'кто держит открытыми файлы и порты',
  flags: { '-i': 'сетевые соединения; после него можно назвать порт', '-n': 'адреса цифрами', '-P': 'порты цифрами', '+L1': 'удалённые файлы, которые кто-то ещё держит: место они не отдают' },
  args: [':порт, например :8080'],
}

const shortName = (proc: Proc) => proc.command.split(' ')[0]!.split('/').at(-1)!.slice(0, 9)
const fd = (number: number, mode: string) => `${String(number).padStart(4)}${mode} `

const lsof: Command = {
  pkg: 'lsof',
  manual: lsofManual,
  run: ({ m, args, user }) => {
    const keys = args.filter((word) => /^-[nPi]+$/.test(word)).join('')
    const door = args.map((word) => /^(?:-[nP]*i)?(?:tcp)?:(\d+)$/i.exec(word)?.[1]).find(Boolean)
    const strange = args.find((word) => !/^-[nPi]+$/.test(word) && word !== '+L1' && !/^(?:-[nP]*i)?(?:tcp)?:\d+$/i.test(word))
    if (strange || args.length === 0) return notHere('lsof здесь умеет два вопроса: кто занял порт, lsof -i :8080, и какие удалённые файлы ещё открыты, lsof +L1')
    // Чужие программы видит только root.
    const seen = m.procs.filter((proc) => user === 'root' || proc.user === user)
    if (args.includes('+L1')) {
      const rows = seen.flatMap((proc) => (proc.open ?? []).filter((file) => file.deleted).map((file, index) => [shortName(proc), String(proc.pid), proc.user, fd(index + 4, 'w'), 'REG', '8,1', String(file.size), '0', String(131_072 + proc.pid + index), `${file.path} (deleted)`]))
      return rows.length > 0 ? { out: table([['COMMAND', 'PID', 'USER', '  FD  ', 'TYPE', 'DEVICE', 'SIZE/OFF', 'NLINK', 'NODE', 'NAME'], ...rows], { right: [1, 2, 4, 5, 6, 7, 8] }) } : { code: 1 }
    }
    const [plainIp, plainPort] = [keys.includes('n'), keys.includes('P')]
    const rows = seen.flatMap((proc) =>
      proc.ports
        .filter((port) => !door || port.port === Number(door))
        .map((port, index) => {
          const host = port.ip === '0.0.0.0' ? '*' : port.ip === '127.0.0.1' && !plainIp ? 'localhost' : port.ip
          return [shortName(proc), String(proc.pid), proc.user, fd((shortName(proc) === 'nginx' ? 6 : 3) + index, 'u'), 'IPv4', String(18_900 + proc.pid * 3 + index), '0t0', port.proto.toUpperCase(), `${host}:${(!plainPort && SERVICES[port.port]) || port.port}${port.proto === 'tcp' ? ' (LISTEN)' : ''}`]
        }),
    )
    return rows.length > 0 ? { out: table([['COMMAND', 'PID', 'USER', '  FD  ', 'TYPE', 'DEVICE', 'SIZE/OFF', 'NODE', 'NAME'], ...rows], { right: [1, 2, 4, 5, 6, 7] }) } : { code: 1 }
  },
}

// ---------- ядро и входы ----------

const KERNEL = '6.8.0-88-generic'

const dmesgManual: Manual = { about: 'что говорило ядро с момента загрузки: диски, память, сеть', flags: { '-T': 'обычные часы вместо секунд от загрузки' } }
const dmesg: Command = {
  manual: dmesgManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, dmesgManual)
    if (isResult(opts)) return opts
    const { m, user } = ctx
    if (user !== 'root') return { err: 'dmesg: read kernel buffer failed: Operation not permitted\n', code: 1 }
    const boot = [
      { at: m.boot, text: `Linux version ${KERNEL} (buildd@lcy02-amd64-087) #89-Ubuntu SMP PREEMPT_DYNAMIC` },
      { at: m.boot + 1204, text: 'EXT4-fs (sda1): mounted filesystem with ordered data mode. Quota mode: none.' },
    ]
    const lines = [...boot, ...m.journal.filter((line) => line.who === 'kernel' && line.at >= m.boot)]
    const stamp = (at: number) => {
      const { weekday, month, day, year } = parts(at)
      return opts.has('-T') ? `${weekday} ${month} ${String(day).padStart(2)} ${clock(at)} ${year}` : ((at - m.boot) / 1000).toFixed(6).padStart(12)
    }
    return { out: lines.map(({ at, text }) => `[${stamp(at)}] ${text}\n`).join('') }
  },
}

const lastDate = (at: number) => {
  const { weekday, month, day, hours, minutes } = parts(at)
  return `${weekday} ${month} ${String(day).padStart(2)} ${two(hours)}:${two(minutes)}`
}
const last: Command = {
  manual: { about: 'кто и откуда входил на сервер и когда он перезагружался' },
  run: ({ m }) => {
    // Свой вход ученик сделал за минуту до первой команды; после перезагрузки он входит заново.
    const came = Math.max(m.boot + 60_000, m.now - (m.now % 86_400_000) + 10 * 3_600_000)
    const rows = [
      `${'deploy'.padEnd(8)} ${'pts/0'.padEnd(12)} ${'203.0.113.25'.padEnd(16)} ${lastDate(Math.min(came, m.now))}   still logged in`,
      `${'reboot'.padEnd(8)} ${'system boot'.padEnd(12)} ${KERNEL.padEnd(16)} ${lastDate(m.boot)}   still running`,
    ]
    return { out: `${rows.join('\n')}\n\nwtmp begins ${lastDate(m.boot)}:${two(parts(m.boot).seconds)} ${parts(m.boot).year}\n` }
  },
}

// ---------- tree ----------

const treeManual: Manual = { about: 'рисует папку деревом', flags: { '-a': 'вместе со скрытыми файлами', '-d': 'только папки', '-L': 'на сколько уровней вглубь' }, takes: ['-L'], args: ['какую папку'] }

/** Ветки одной папки. counts - сколько всего нашлось папок и файлов. */
function branches({ m, user, tty }: Ctx, path: string, look: { hidden: boolean; dirs: boolean; depth: number }, counts: { dirs: number; files: number }, prefix = ''): string {
  const dir = m.disk[path]
  if (!dir || !allowed(m, user, dir, 'r') || look.depth === 0) return ''
  const names = childrenOf(m.disk, path).filter((name) => (look.hidden || !name.startsWith('.')) && (!look.dirs || kindOf(m, join(path, name)) === 'dir'))
  const paint = (name: string, node: FsNode) => (!tty ? name : node.kind === 'dir' ? blue(name) : node.mode & 0o111 && node.kind === 'file' ? green(name) : name)
  return names
    .map((name, index) => {
      const at = join(path, name)
      const node = m.disk[at]!
      const end = index === names.length - 1
      if (node.kind === 'dir') counts.dirs++
      else counts.files++
      const line = `${prefix}${end ? '└── ' : '├── '}${paint(name, node)}${node.kind === 'link' ? ` -> ${node.to}` : ''}\n`
      return node.kind === 'dir' ? line + branches({ m, user, tty } as Ctx, at, { ...look, depth: look.depth - 1 }, counts, `${prefix}${end ? '    ' : '│   '}`) : line
    })
    .join('')
}
const kindOf = (m: Machine, path: string) => m.disk[path]?.kind

const tree: Command = {
  pkg: 'tree',
  manual: treeManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, treeManual)
    if (isResult(opts)) return opts
    const [target = '.'] = opts.rest
    const found = find(ctx.m, target, ctx.user)
    if (isError(found) || found.node.kind !== 'dir') return { out: `${target}  [error opening dir]\n\n0 directories, 0 files\n`, code: 2 }
    // Саму папку tree тоже считает.
    const counts = { dirs: 1, files: 0 }
    const body = branches(ctx, found.path, { hidden: opts.has('-a'), dirs: opts.has('-d'), depth: Number(opts.get('-L') ?? 99) }, counts)
    const files = opts.has('-d') ? '' : `, ${counts.files} file${counts.files === 1 ? '' : 's'}`
    return { out: `${ctx.tty ? blue(target) : target}\n${body}\n${counts.dirs} director${counts.dirs === 1 ? 'y' : 'ies'}${files}\n` }
  },
}

export const commands: Record<string, Command> = { lsof, dmesg, last, tree }
