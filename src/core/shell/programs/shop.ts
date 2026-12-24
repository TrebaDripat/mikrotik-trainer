import { find, freeSpace, FS_TEXT, isError, readFile } from '../fs'
import type { Machine, Program, StartCtx, Started } from '../types'
import { portOwner } from './nginx'

/** Программы магазина: api, worker и база. Что с ними будет, решают файлы и переменные на учебном сервере. */

/** python3 файл.py: сначала сам файл должен найтись и открыться. */
function script(m: Machine, { command, user, cwd }: StartCtx): { path: string; text: string } | Started {
  const path = command.split(/\s+/).find((word) => word.endsWith('.py')) ?? ''
  const file = readFile(m, path.startsWith('/') ? path : `${cwd}/${path}`, user)
  if (!isError(file)) return { path, text: file.text }
  const number = file === 'ENOENT' ? 2 : file === 'EACCES' ? 13 : 21
  return { ok: false, status: '2/INVALIDARGUMENT', log: [`/usr/bin/python3: can't open file '${path}': [Errno ${number}] ${FS_TEXT[file]}`] }
}
const failed = (value: { path: string; text: string } | Started): value is Started => 'ok' in value

/** Ошибка Python: снизу то, что важно. */
const traceback = (path: string, line: number, code: string, message: string) => ['Traceback (most recent call last):', `  File "${path}", line ${line}, in <module>`, `    ${code}`, message]

export const versionIn = (text: string) => /^VERSION = "([^"]+)"/m.exec(text)?.[1] ?? '?'

export const api: Program = {
  match: (command) => /python3?\s+\S*app\.py/.test(command),
  start: (m, ctx) => {
    const file = script(m, ctx)
    if (failed(file)) return file
    const { env } = ctx
    if (env.DATABASE_URL === undefined) return { ok: false, status: '1/FAILURE', log: traceback(file.path, 8, 'DATABASE_URL = os.environ["DATABASE_URL"]', "KeyError: 'DATABASE_URL'") }
    const port = Number(env.PORT ?? 8080)
    if (!Number.isInteger(port)) return { ok: false, status: '1/FAILURE', log: traceback(file.path, 10, 'PORT = int(os.environ.get("PORT", "8080"))', `ValueError: invalid literal for int() with base 10: '${env.PORT}'`) }
    if (port < 1024 && ctx.user !== 'root') return { ok: false, status: '1/FAILURE', log: traceback(file.path, 22, 'HTTPServer((HOST, PORT), Api).serve_forever()', 'PermissionError: [Errno 13] Permission denied') }
    if (portOwner(m, port)) return { ok: false, status: '1/FAILURE', log: traceback(file.path, 22, 'HTTPServer((HOST, PORT), Api).serve_forever()', 'OSError: [Errno 98] Address already in use') }
    const ip = env.HOST ?? '127.0.0.1'
    const version = versionIn(file.text)
    return { ok: true, log: [`shop-api ${version} слушает ${ip}:${port}`], ports: [{ proto: 'tcp', ip, port }], cpu: 0.7, mem: 86, running: { version, database: env.DATABASE_URL } }
  },
}

export const worker: Program = {
  match: (command) => /python3?\s+\S*worker\.py/.test(command),
  start: (m, ctx) => {
    const file = script(m, ctx)
    if (failed(file)) return file
    if (ctx.env.DATABASE_URL === undefined) return { ok: false, status: '1/FAILURE', log: traceback(file.path, 5, 'DATABASE_URL = os.environ["DATABASE_URL"]', "KeyError: 'DATABASE_URL'") }
    return { ok: true, log: ['shop-worker ждёт заказы'], cpu: 0.1, mem: 48 }
  },
}

export const DB_DATA = '/var/lib/postgresql/16/main'

export const postgres: Program = {
  match: (command) => /postgres/.test(command),
  start: (m) => {
    if (isError(find(m, DB_DATA, 'root'))) return { ok: false, status: '2/INVALIDARGUMENT', log: [`postgres: could not access directory "${DB_DATA}": No such file or directory`] }
    if (freeSpace(m) === 0) return { ok: false, status: '1/FAILURE', log: ['FATAL:  could not write lock file "postmaster.pid": No space left on device'] }
    if (portOwner(m, 5432, 'postgresql.service')) return { ok: false, status: '1/FAILURE', log: ['LOG:  could not bind IPv4 address "127.0.0.1": Address already in use', 'FATAL:  could not create any TCP/IP sockets'] }
    return { ok: true, log: ['LOG:  database system is ready to accept connections'], ports: [{ proto: 'tcp', ip: '127.0.0.1', port: 5432 }], cpu: 0.3, mem: 164 }
  },
}
