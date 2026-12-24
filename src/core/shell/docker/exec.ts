import { isResult, parseArgs } from '../args'
import { FS_TEXT, isError, writeFile } from '../fs'
import type { Machine, Result } from '../types'
import { dumpBase, readBase, runSql, writeBase } from './db'
import { filesOf, innerOf, keepChanges, readInside } from './inner'
import { isReady, knock, resolveFrom } from './net'
import { askFrom, portsIn, sitesInside } from './serve'
import { hasTool, shell, type Room } from './sh'
import { containerById, imageOf, patchContainer } from './state'
import { runLocal } from './tools'
import type { Container } from './types'

/** Команда внутри работающего контейнера: docker exec, проверка здоровья и короткие программы вроде echo. */
export interface Inside {
  user?: string
  cwd?: string
  env?: Record<string, string>
  stdin: string | null
  tty: boolean
}

interface Call {
  m: Machine
  c: Container
  inner: Machine
  args: string[]
  stdin: string | null
  tty: boolean
}

const known = (names: string) => Object.fromEntries(names.split(' ').map((flag) => [flag, '']))

function parseUrl(address: string) {
  const [, scheme = 'http', host = '', given, path = '/'] = /^(?:(https?):\/\/)?([^:/]+)(?::(\d+))?(\/.*)?$/.exec(address) ?? []
  return host ? { scheme: scheme as 'http' | 'https', host, port: Number(given ?? (scheme === 'https' ? 443 : 80)), path } : null
}

// ---------- сеть ----------

function curl({ m, c, args }: Call): Result {
  const opts = parseArgs({ name: 'curl', args }, { flags: known('-s -S -f -i -I -X -d -H -o -w -k -L -m --max-time'), takes: ['-X', '-d', '-H', '-o', '-w', '-m', '--max-time'] })
  if (isResult(opts)) return opts
  const url = parseUrl(opts.rest[0] ?? '')
  if (!url) return { err: "curl: (2) no URL specified\ncurl: try 'curl --help' or 'curl --manual' for more information\n", code: 2 }
  const fail = (code: number, text: string, now = m): Result => ({ m: now, err: opts.has('-s') && !opts.has('-S') ? '' : `curl: (${code}) ${text}\n`, code })
  const reply = askFrom(m, c, { ...url, method: opts.get('-X') ?? (opts.has('-d') ? 'POST' : 'GET'), insecure: opts.has('-k') }, 'curl/8.14.1')
  if (reply === 'noname') return fail(6, `Could not resolve host: ${url.host}`)
  if (reply.failure === 'expired') return fail(60, 'SSL certificate problem: certificate has expired')
  if (reply.failure === 'reset') return fail(52, 'Empty reply from server')
  if (reply.status === null) return fail(reply.failure === 'timeout' ? 28 : 7, `Failed to connect to ${url.host} port ${url.port} after ${reply.failure === 'timeout' ? 134_212 : 0} ms: Could not connect to server`)
  if (opts.has('-f') && reply.status >= 400) return fail(22, `The requested URL returned error: ${reply.status}`, reply.m)
  const head = opts.has('-I', '-i') ? `HTTP/1.1 ${reply.status}\nServer: ${reply.server}\nContent-Type: ${reply.type}\n${reply.location ? `Location: ${reply.location}\n` : ''}\n` : ''
  const body = opts.has('-I') || opts.get('-o') ? '' : reply.body.replaceAll('\r\n', '\n').replace(/\n?$/, '\n')
  return { m: reply.m, out: `${head}${body}${(opts.get('-w') ?? '').replaceAll('%{http_code}', String(reply.status)).replaceAll('\\n', '\n')}` }
}

/** wget из Alpine: ключей у него меньше, а слова ошибок другие. */
function wget({ m, c, args }: Call): Result {
  const url = parseUrl(args.find((word, index) => !word.startsWith('-') && word !== '-' && !/^-[a-z]*[OT]$/.test(args[index - 1] ?? '')) ?? '')
  if (!url) return { err: 'BusyBox v1.37.0 multi-call binary.\n\nUsage: wget [-cqS] [--spider] [-O FILE] URL...\n', code: 1 }
  const reply = askFrom(m, c, { ...url, method: 'GET', insecure: true }, 'Wget')
  if (reply === 'noname') return { err: `wget: bad address '${url.host}${url.port === 80 ? '' : `:${url.port}`}'\n`, code: 1 }
  if (reply.status === null) return { err: `wget: can't connect to remote host (${resolveFrom(m, c, url.host)}): Connection refused\n`, code: 1 }
  if (reply.status >= 400) return { m: reply.m, err: `wget: server returned error: HTTP/1.1 ${reply.status}\n`, code: 1 }
  return { m: reply.m, out: args.includes('--spider') || !args.some((word) => /^-[a-z]*O-?$/.test(word)) ? '' : reply.body.replace(/\n?$/, '\n') }
}

function ping({ m, c, args }: Call): Result {
  const host = args.find((word, index) => !word.startsWith('-') && !/^-[a-zA-Z]$/.test(args[index - 1] ?? ''))
  if (!host) return { err: 'BusyBox v1.37.0 multi-call binary.\n\nUsage: ping [OPTIONS] HOST\n', code: 1 }
  const ip = resolveFrom(m, c, host)
  if (!ip) return { err: `ping: bad address '${host}'\n`, code: 1 }
  const count = Math.min(10, Number(args[args.indexOf('-c') + 1]) || 3)
  // Порт для ping не нужен: хватает того, что по адресу кто-то есть.
  const door = knock(m, c, ip, 0)
  const alive = door !== 'unreachable' && door !== 'timeout'
  const lines = alive ? Array.from({ length: count }, (_, seq) => `64 bytes from ${ip}: seq=${seq} ttl=64 time=0.${String(71 + ((seq * 13) % 29)).padStart(3, '0')} ms\n`).join('') : ''
  return { m: { ...m, now: m.now + count * 1000 }, out: `PING ${host} (${ip}): 56 data bytes\n${lines}\n--- ${host} ping statistics ---\n${count} packets transmitted, ${alive ? count : 0} packets received, ${alive ? 0 : 100}% packet loss\n${alive ? 'round-trip min/avg/max = 0.071/0.084/0.099 ms\n' : ''}${args.includes('-c') ? '' : '^C\nтренажёр: без -c 3 настоящий ping шёл бы, пока не нажмёшь Ctrl+C\n'}`, code: alive ? 0 : 1 }
}

const lookup = ({ m, c, args }: Call): string | null => resolveFrom(m, c, args.find((word) => !word.startsWith('-') && word !== 'hosts') ?? '')

// ---------- база ----------

function psql({ m, c, args, stdin, tty }: Call): Result {
  const opts = parseArgs({ name: 'psql', args }, { flags: known('-U -d -c -f -h -p -t -A -q -1 -X -v'), takes: ['-U', '-d', '-c', '-f', '-h', '-p', '-v'] })
  if (isResult(opts)) return opts
  const socket = 'connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: '
  const base = readBase(m, c)
  if (!base || !isReady(m, c)) return { err: `psql: error: ${socket}No such file or directory\n\tIs the server running locally and accepting connections on that socket?\n`, code: 2 }
  const user = opts.get('-U') ?? c.env.PGUSER ?? 'root'
  const name = opts.get('-d') ?? opts.rest[0] ?? user
  if (user !== base.user) return { err: `psql: error: ${socket}FATAL:  role "${user}" does not exist\n`, code: 2 }
  if (name !== base.name) return { err: `psql: error: ${socket}FATAL:  database "${name}" does not exist\n`, code: 2 }
  const file = opts.get('-f')
  const text = file ? readInside(m, c, file.startsWith('/') ? file : `${c.workdir}/${file}`) : (opts.get('-c') ?? stdin)
  if (file && text === null) return { err: `psql: error: ${file}: No such file or directory\n`, code: 1 }
  if (text === null) return tty ? { out: `psql (${c.env.PG_VERSION})\nType "help" for help.\n\n${name}=# \\q\nтренажёр: разговора с psql здесь нет, дай запрос сразу: psql -U ${user} -d ${name} -c 'SELECT count(*) FROM orders;'\n` } : {}
  const { out = '', err, orders } = runSql(base, text, m.now)
  return { m: orders === base.orders ? m : writeBase(m, c.id, { ...base, orders }), out: opts.has('-t') ? out.replace(/^.*\n-+[-+]*\n/gm, '').replace(/\(\d+ rows?\)\n\n?/g, '\n') : opts.has('-q') ? out.replace(/^(SET|DROP TABLE|CREATE TABLE|ALTER TABLE|COPY \d+)\n/gm, '') : out, err, code: err && opts.has('-c') ? 1 : 0 }
}

function pgDump({ m, c, args }: Call): Result {
  const opts = parseArgs({ name: 'pg_dump', args }, { flags: known('-U -d -h -p -c --clean --if-exists --no-owner -O'), takes: ['-U', '-d', '-h', '-p'] })
  if (isResult(opts)) return opts
  const base = readBase(m, c)
  const user = opts.get('-U') ?? 'root'
  if (!base || user !== base.user) return { err: `pg_dump: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: ${base ? `FATAL:  role "${user}" does not exist` : 'No such file or directory'}\n`, code: 1 }
  return { out: dumpBase(base.orders, m.now, c.env.PG_VERSION, opts.has('-c', '--clean')) }
}

// ---------- всё остальное ----------

const interiors = (c: Container) => (c.running?.program === 'nginx' ? [`nginx: master process ${c.argv.slice(-3).join(' ')}`, 'nginx: worker process'] : [c.argv.filter((word) => !word.endsWith('entrypoint.sh')).join(' ')])

const OUTER: Record<string, (call: Call) => Result> = {
  curl,
  wget,
  ping,
  psql,
  pg_dump: pgDump,
  pg_isready: ({ m, c, args }) => {
    const at = args[args.indexOf('-h') + 1]
    const place = `${args.includes('-h') ? at : '/var/run/postgresql'}:5432`
    return isReady(m, c) && c.running?.program === 'postgres' ? { out: `${place} - accepting connections\n` } : { out: `${place} - no response\n`, code: 2 }
  },
  getent: (call) => {
    const ip = lookup(call)
    return ip ? { out: `${ip.padEnd(16)}${call.args.at(-1)}\n` } : { code: 2 }
  },
  nslookup: (call) => {
    const [host = ''] = call.args
    const ip = lookup(call)
    const head = 'Server:\t\t127.0.0.11\nAddress:\t127.0.0.11:53\n\n'
    return ip ? { out: `${head}Non-authoritative answer:\nName:\t${host}\nAddress: ${ip}\n\n` } : { out: `${head}** server can't find ${host}: NXDOMAIN\n\n`, code: 1 }
  },
  'redis-cli': ({ args }) => (/^ping$/i.test(args.at(-1) ?? '') ? { out: 'PONG\n' } : { err: 'тренажёр: redis-cli здесь отвечает только на ping\n', code: 1 }),
  nginx: ({ m, c, args }) => {
    if (args.includes('-v')) return { err: `nginx version: nginx/${c.env.NGINX_VERSION}\n` }
    const sites = sitesInside(m, c)
    const conf = '/etc/nginx/nginx.conf'
    if (typeof sites === 'string') return { err: `nginx: [emerg] ${sites}\n${args.includes('-t') ? `nginx: configuration file ${conf} test failed\n` : ''}`, code: 1 }
    if (args.includes('-t')) return { err: `nginx: the configuration file ${conf} syntax is ok\nnginx: configuration file ${conf} test is successful\n` }
    return args.join(' ') === '-s reload' ? { m: patchContainer(m, c.id, { listen: portsIn(sites), running: { ...c.running, sites: JSON.stringify(sites) } }) } : { err: 'тренажёр: nginx внутри контейнера понимает -t, -v и -s reload\n', code: 1 }
  },
  // Программа контейнера видит себя первой и чужих не видит вовсе.
  ps: ({ c, inner }) => ({ out: `PID   USER     TIME  COMMAND\n${[...interiors(c), 'ps'].map((line, index) => `${String(index === 0 ? 1 : 28 + index).padStart(5)} ${(index === 1 && c.running?.program === 'nginx' ? 'nginx' : inner.user).padEnd(8)}  0:00 ${line}\n`).join('')}` }),
}

const isOption = (word: string | undefined) => word !== undefined && /^-[a-z]*c$/.test(word)

/** missing - такой программы в образе нет: у docker exec на это свой ответ. */
export function execInside(m: Machine, id: string, words: string[], inside: Inside): Result & { missing?: true } {
  const c = containerById(m, id)!
  const inner = innerOf(m, c, inside.user || c.user, inside.cwd ?? c.workdir, inside.env)
  if (!inner) return { err: `unable to find user ${inside.user}: no matching entries in passwd file\n`, code: 126 }
  const [first = '', ...args] = words
  const name = first.replace(/^\/(usr\/)?(local\/)?s?bin\//, '')
  const { stdin, tty } = inside
  if (!hasTool(imageOf(m, c), filesOf(m, c), name)) return inner.disk[first] ? { err: `тренажёр: выполнить файл ${first} внутри контейнера здесь нельзя\n`, code: 1 } : { missing: true, code: 127 }

  if (name === 'sh' || name === 'bash') {
    const line = isOption(args[0]) ? args[1] : stdin
    if (!line) return {}
    const who = name === 'bash' ? 'bash: line 1' : 'sh: 1'
    const room: Room<Machine> = {
      look: (now, cwd) => innerOf(now, containerById(now, id)!, inside.user || c.user, cwd, inside.env)!,
      run: (now, list, cwd, input, screen) => {
        const done = execInside(now, id, list, { ...inside, cwd, stdin: input, tty: screen })
        return { state: done.m ?? now, out: done.out ?? '', err: done.missing ? `${who}: ${list[0]}: ${name === 'bash' ? 'command ' : ''}not found\n` : (done.err ?? ''), code: done.code ?? 0 }
      },
      write: (now, path, text, append, cwd) => {
        const look = innerOf(now, containerById(now, id)!, inside.user || c.user, cwd, inside.env)!
        const next = writeFile(look, path, text, look.user, append)
        if (isError(next)) return { why: FS_TEXT[next] }
        const kept = keepChanges(now, id, look.disk, next.disk, look.user)
        return typeof kept === 'string' ? { why: 'Read-only file system' } : kept
      },
    }
    const lines = isOption(args[0]) ? [line] : line.split('\n').filter((item) => item.trim() && !item.startsWith('#'))
    let result: Result = { m }
    for (const item of lines) {
      const done = shell(result.m!, item, inner.cwd, room, { who, stdin: isOption(args[0]) ? stdin : null, tty })
      result = { m: done.state, out: (result.out ?? '') + done.out, err: (result.err ?? '') + done.err, code: done.code }
    }
    return result
  }

  const outer = OUTER[name]
  if (outer) return outer({ m, c, inner, args, stdin, tty })
  const done = runLocal(inner, name, args, stdin, tty)
  if (!done) return { err: `тренажёр: ${name} внутри контейнера здесь не работает\n`, code: 1 }
  const { m: after, ...result } = done
  if (!after) return result
  const kept = after.disk === inner.disk ? m : keepChanges(m, id, inner.disk, after.disk, inner.user)
  return typeof kept === 'string' ? { err: `${name}: ${kept}: Read-only file system\n`, code: 1 } : { ...result, m: { ...kept, now: Math.max(kept.now, after.now) } }
}
