import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs, type Opts } from '../args'
import { dumpBase, runSql } from '../docker/db'
import { freeSpace, FS_TEXT, homeOf, isError, readFile, writeFile } from '../fs'
import { SHOP } from '../shop'
import { isUp } from '../systemd'
import type { Command, Ctx, Result } from '../types'
import { knock, resolve } from './network'

export const topic = 'База данных'

const PKG = 'postgresql-16'
const VERSION = '16.11 (Ubuntu 16.11-0ubuntu0.24.04.1)'
/** Копия базы магазина, какой её напечатал бы pg_dump в момент at. */
export const serverDump = (orders: number, at: number, clean = false) => dumpBase(orders, at, VERSION, clean)
const { name: SHOP_DB, user: SHOP_ROLE, password: PASSWORD } = SHOP.database
const ROLES = ['postgres', SHOP_ROLE]
const BASES = ['postgres', SHOP_DB, 'template1']

const LINK = { '-h': 'на каком сервере база; без него — через файл-сокет на этом же', '-p': 'какой порт', '-U': 'под какой ролью войти', '-d': 'какая база' }

/** Пароль из ~/.pgpass: сервер:порт:база:роль:пароль, звёздочка подходит ко всему. Файл, открытый чужим, клиент не читает. */
function savedPassword({ m, user }: Ctx, wanted: string[]): { password?: string; warning: string } {
  const path = `${homeOf(m, user)}/.pgpass`
  const file = readFile(m, path, user)
  if (isError(file)) return { warning: '' }
  if (file.mode & 0o077) return { warning: `WARNING: password file "${path}" has group or world access; permissions should be u=rw (0600) or less\n` }
  const line = file.text.split('\n').map((text) => text.split(':')).find((parts) => parts.length >= 5 && wanted.every((value, index) => parts[index] === '*' || parts[index] === value))
  return { password: line?.slice(4).join(':'), warning: '' }
}

/** Дойти до базы: адрес, роль, пароль. Ошибка - теми же словами, что у libpq. */
function connect(ctx: Ctx, program: string, opts: Opts, name: string | undefined): { db: string; warning: string } | { trouble: string } {
  const { m, user, env } = ctx
  const target = opts.get('-d', '--dbname') ?? name ?? env.PGDATABASE ?? ''
  const url = /^postgres(?:ql)?:\/\/(?:([^:@/]+)(?::([^@]*))?@)?([^:/?]*)(?::(\d+))?(?:\/([^?]*))?/.exec(target)
  const host = (url ? url[3] : opts.get('-h')) || env.PGHOST || ''
  const port = (url ? url[4] : opts.get('-p')) ?? env.PGPORT ?? '5432'
  const role = (url ? url[1] : opts.get('-U')) ?? env.PGUSER ?? user
  const db = (url ? url[5] : target) || role
  let where = `connection to server on socket "/var/run/postgresql/.s.PGSQL.${port}" failed: `
  let warning = ''
  const refuse = (text: string) => ({ trouble: `${warning}${program}: error: ${where}${text}\n` })
  const fatal = (text: string) => refuse(`FATAL:  ${text}`)
  if (!host || host.startsWith('/')) {
    if (!isUp(m, 'postgresql') || port !== '5432') return refuse('No such file or directory\n\tIs the server running locally and accepting connections on that socket?')
    // Через сокет база верит имени пользователя Linux: оно должно совпасть с ролью.
    if (role !== user) return fatal(`Peer authentication failed for user "${role}"`)
  } else {
    const ip = resolve(m, host)
    if (!ip) return { trouble: `${program}: error: could not translate host name "${host}" to address: Name or service not known\n` }
    where = `connection to server at "${host}"${ip === host ? '' : ` (${ip})`}, port ${port} failed: `
    const door = knock(m, ip, Number(port))
    if (door !== 'open') return refuse(`Connection ${door === 'refused' ? 'refused' : 'timed out'}\n\tIs the server running on that host and accepting TCP/IP connections?`)
    const saved = savedPassword(ctx, [host, port, db, role])
    const password = url?.[2] ?? env.PGPASSWORD ?? saved.password
    warning = saved.warning
    if (password === undefined) return refuse('fe_sendauth: no password supplied')
    if (role !== SHOP_ROLE || decodeURIComponent(password) !== PASSWORD) return fatal(`password authentication failed for user "${role}"`)
  }
  if (!ROLES.includes(role)) return fatal(`role "${role}" does not exist`)
  if (!BASES.includes(db)) return fatal(`database "${db}" does not exist`)
  return { db, warning }
}

const LIST = `                                                List of databases
   Name    |  Owner   | Encoding | Locale Provider | Collate |  Ctype  | ICU Locale | ICU Rules |   Access privileges   
-----------+----------+----------+-----------------+---------+---------+------------+-----------+-----------------------
 postgres  | postgres | UTF8     | libc            | C.UTF-8 | C.UTF-8 |            |           | 
 shop      | shop     | UTF8     | libc            | C.UTF-8 | C.UTF-8 |            |           | 
 template0 | postgres | UTF8     | libc            | C.UTF-8 | C.UTF-8 |            |           | =c/postgres          +
           |          |          |                 |         |         |            |           | postgres=CTc/postgres
 template1 | postgres | UTF8     | libc            | C.UTF-8 | C.UTF-8 |            |           | =c/postgres          +
           |          |          |                 |         |         |            |           | postgres=CTc/postgres
(4 rows)

`

/** Ключи -t и -A: без заголовка и рамок. Так ответ удобно взять в скрипт. */
function bare(out: string, unaligned: boolean): string {
  const rows = out.split('\n').filter((line, index, all) => line !== '' && !/^\(\d+ rows?\)$/.test(line) && !/^-+(\+-+)*$/.test(line) && !/^-+(\+-+)*$/.test(all[index + 1] ?? ''))
  return rows.map((line) => `${unaligned ? line.split('|').map((cell) => cell.trim()).join('|') : line}\n`).join('')
}

const psqlManual: Manual = {
  about: 'задаёт вопросы базе PostgreSQL',
  flags: { ...LINK, '-c': 'выполнить один запрос и выйти', '-f': 'выполнить всё из файла', '-l': 'какие базы есть', '-t': 'только данные, без заголовка', '-A': 'без пробелов для красоты', '-q': 'молча', '-v': 'настройка: ON_ERROR_STOP=1 — остановиться на первой ошибке' },
  takes: ['-h', '-p', '-U', '-d', '-c', '-f', '-v'],
  args: ['какая база: имя или адрес целиком'],
}

const psql: Command = {
  pkg: PKG,
  manual: psqlManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, psqlManual)
    if (isResult(opts)) return opts
    const { m, stdin, user } = ctx
    // Без базы psql -l идёт в служебную postgres.
    const link = connect(ctx, 'psql', opts, opts.rest[0] ?? (opts.has('-l') ? 'postgres' : undefined))
    if ('trouble' in link) return { err: link.trouble, code: 2 }
    if (opts.has('-l')) return { out: LIST }
    const path = opts.get('-f')
    const file = path === undefined ? null : readFile(m, path, user)
    if (isError(file)) return { err: `psql: error: ${path}: ${FS_TEXT[file]}\n`, code: 1 }
    const asked = opts.all('-c')
    const sql = asked.length > 0 ? asked.join(';\n') : (file?.text ?? stdin)
    if (sql === null) return notHere('живой psql ждал бы запросов с клавиатуры. Здесь передай запрос сразу: psql … -c "SELECT count(*) FROM orders"')

    if (link.db !== SHOP_DB) {
      const [, table] = /\b(?:from|into|table|update|copy)\s+(?:public\.)?(\w+)/i.exec(sql) ?? []
      if (table) return { err: `${link.warning}ERROR:  relation "${table}" does not exist\nLINE 1: ${sql.split('\n')[0]}\n        ${' '.repeat(Math.max(0, sql.split('\n')[0]!.indexOf(table)))}^\n`, code: 1 }
    }
    // Читать полный диск не мешает, записать уже ничего нельзя.
    if (freeSpace(m) === 0 && /^\s*(insert|copy|create|update)\b/im.test(sql)) return { err: 'ERROR:  could not extend file "base/16384/16412": No space left on device\nHINT:  Check free disk space.\n', code: 1 }
    const { out = '', err = '', orders } = runSql({ user: SHOP_ROLE, password: PASSWORD, name: SHOP_DB, orders: m.orders }, sql, m.now)
    // Ошибка в файле не останавливает psql, и код выхода остаётся нулём: копия могла вернуться не вся.
    const stop = opts.all('-v').some((word) => /^ON_ERROR_STOP=(1|on)$/i.test(word))
    const failed = /^ERROR:/m.test(err)
    const text = opts.has('-t') ? bare(out, opts.has('-A')) : opts.has('-q') ? out.replace(/^(SET|DROP TABLE|CREATE TABLE|ALTER TABLE|COPY \d+)\n/gm, '') : out
    return { m: { ...m, orders }, out: text, err: link.warning + err, code: failed ? (asked.length > 0 ? 1 : stop ? 3 : 0) : /^тренажёр:/m.test(err) ? 1 : 0 }
  },
}

const dumpManual: Manual = {
  about: 'делает копию базы: печатает команды, из которых она соберётся заново',
  flags: { ...LINK, '-f': 'в какой файл записать', '-F': 'вид копии: p — обычный текст', '--clean': 'добавить команды, которые сначала уберут старые таблицы', '--if-exists': 'и не ругаться, если их нет', '-c': 'то же, что --clean' },
  takes: ['-h', '-p', '-U', '-d', '-f', '-F'],
  args: ['какая база: имя или адрес целиком'],
}

const pgDump: Command = {
  pkg: PKG,
  full: 'error: could not write to output file',
  manual: dumpManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, dumpManual)
    if (isResult(opts)) return opts
    const { m, user } = ctx
    const link = connect(ctx, 'pg_dump', opts, opts.rest[0])
    if ('trouble' in link) return { err: link.trouble, code: 1 }
    if (!/^p?$/.test(opts.get('-F') ?? '')) return notHere('копия здесь бывает только обычным текстом, без -F')
    const dump = serverDump(m.orders, m.now, opts.has('--clean', '-c'))
    // В служебной базе postgres таблиц нет: от копии остаются начало и конец.
    const text = link.db === SHOP_DB ? dump : dump.replace(/\n(DROP|CREATE) TABLE[\s\S]*PRIMARY KEY \(id\);\n/, '\n')
    const path = opts.get('-f')
    if (path === undefined) return { out: text, err: link.warning }
    const written = writeFile(m, path, text, user)
    if (written === 'ENOSPC') return { err: `pg_dump: error: could not write to output file: ${FS_TEXT.ENOSPC}\n`, code: 1 }
    return isError(written) ? { err: `pg_dump: error: could not open output file "${path}": ${FS_TEXT[written]}\n`, code: 1 } : { m: written, err: link.warning }
  },
}

const readyManual: Manual = { about: 'отвечает ли база', flags: { '-h': LINK['-h'], '-p': LINK['-p'] }, takes: ['-h', '-p'] }
const pgIsReady: Command = {
  pkg: PKG,
  manual: readyManual,
  run: (ctx): Result => {
    const opts = parseArgs(ctx, readyManual)
    if (isResult(opts)) return opts
    const host = opts.get('-h')
    const port = opts.get('-p') ?? '5432'
    const ip = host && resolve(ctx.m, host)
    const alive = host ? Boolean(ip) && knock(ctx.m, ip!, Number(port)) === 'open' : isUp(ctx.m, 'postgresql') && port === '5432'
    return { out: `${host ?? '/var/run/postgresql'}:${port} - ${alive ? 'accepting connections' : 'no response'}\n`, code: alive ? 0 : 2 }
  },
}

export const commands: Record<string, Command> = { psql, pg_dump: pgDump, pg_isready: pgIsReady }
