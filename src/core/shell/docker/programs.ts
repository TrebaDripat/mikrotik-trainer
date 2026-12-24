import { freeSpace } from '../fs'
import { programFor } from '../programs'
import type { Disk, Machine, Port } from '../types'
import { readBase, writeBase } from './db'
import { errorStamp } from './front'
import { filesOf, innerOf, readInside } from './inner'
import { sitePackages } from './library'
import { execInside } from './exec'
import { portsIn, sitesInside } from './serve'
import { hasTool } from './sh'
import { containerById, imageOf } from './state'
import type { Container } from './types'

/** Что делает программа, когда контейнер запустили: nginx, база, Redis, части магазина или короткая команда. */
export interface Life {
  m: Machine
  log: { text: string; err: boolean }[]
  /** Работает дальше. */
  up?: { listen: Port[]; running: Record<string, string>; cpu: number; mem: number }
  /** Закончилась сразу, с таким кодом. */
  exit?: number
  /** Docker не смог её даже запустить. */
  broken?: { text: string; code: number }
}

const tcp = (port: number, ip = '0.0.0.0'): Port => ({ proto: 'tcp', ip, port })
const said = (lines: string[], err = false) => lines.map((text) => ({ text, err }))
const noFile = (name: string) => `failed to create task for container: failed to create shim task: OCI runtime create failed: runc create failed: unable to start container process: error during container init: exec: "${name}": executable file not found in $PATH`

const pgStamp = (at: number) => `${new Date(at).toISOString().slice(0, 10)} ${new Date(at).toISOString().slice(11, 23)} UTC`
const redisStamp = (at: number) => {
  const [, day, month, year] = /(\d\d) (\w{3}) (\d{4})/.exec(new Date(at).toUTCString()) ?? []
  return `${day} ${month} ${year} ${new Date(at).toISOString().slice(11, 23)}`
}

// ---------- nginx ----------

function nginx(m: Machine, c: Container, args: string): Life {
  const version = c.env.NGINX_VERSION ?? '1.30.0'
  const own = filesOf(m, c)['/etc/nginx/conf.d/default.conf']?.includes('listen  [::]:80;')
  const head = c.argv[0] === '/docker-entrypoint.sh' ? ['/docker-entrypoint.sh: /docker-entrypoint.d/ is not empty, will attempt to perform configuration', '/docker-entrypoint.sh: Launching /docker-entrypoint.d/10-listen-on-ipv6-by-default.sh', ...(own ? [] : ['10-listen-on-ipv6-by-default.sh: info: /etc/nginx/conf.d/default.conf differs from the packaged version']), '/docker-entrypoint.sh: Configuration complete; ready for start up'] : []
  const sites = sitesInside(m, c)
  const now = errorStamp(m.now)
  if (typeof sites === 'string') return { m, log: [...said(head), ...said([`${now} [emerg] 1#1: ${sites}`, `nginx: [emerg] ${sites}`], true)], exit: 1 }
  const notices = ['using the "epoll" event method', `nginx/${version}`, `OS: Linux 6.8.0-90-generic`, 'start worker processes', 'start worker process 29'].map((text) => `${now} [notice] 1#1: ${text}`)
  // Без «daemon off;» nginx уходит в фон, первый процесс заканчивается, и вместе с ним весь контейнер.
  if (!args.includes('daemon off')) return { m, log: [...said(head), ...said(notices, true)], exit: 0 }
  return { m, log: [...said(head), ...said(notices, true)], up: { listen: portsIn(sites), running: { program: 'nginx', version, sites: JSON.stringify(sites) }, cpu: 0.02, mem: 9.4 } }
}

// ---------- база ----------

function postgres(m: Machine, c: Container): Life {
  const major = Number(c.env.PG_MAJOR)
  const fail = (lines: string[]): Life => ({ m, log: said(lines, true), exit: 1 })
  // С 18-й версии том ставят на папку выше. Старое место образ узнаёт и отказывается работать: иначе данные легли бы мимо тома.
  const old = c.mounts.find((mount) => mount.to === '/var/lib/postgresql/data')
  if (major >= 18 && old) {
    return fail(['Error: in 18+, these Docker images are configured to store database data in a', '       format which is compatible with "pg_ctlcluster" (specifically, using', '       major-version-specific directory names).', '', '       Counter to that, there appears to be PostgreSQL data in:', '         /var/lib/postgresql/data (unused mount/volume)', '', '       The suggested container configuration for 18+ is to place a single mount', '       at /var/lib/postgresql which will then place PostgreSQL data in a', '       subdirectory.'])
  }
  const home = c.env.PGDATA ?? '/var/lib/postgresql/data'
  const made = readInside(m, c, `${home}/PG_VERSION`)?.trim()
  const start = (at: number) => [`LOG:  starting PostgreSQL ${c.env.PG_VERSION}`, 'LOG:  listening on IPv4 address "0.0.0.0", port 5432', 'LOG:  database system is ready to accept connections'].map((text) => ({ text: `${pgStamp(at)} [1] ${text}`, err: true }))
  const up = (readyAt: number) => ({ listen: [tcp(5432)], running: { program: 'postgres', readyAt: String(readyAt) }, cpu: 0.04, mem: 41.8 })
  if (freeSpace(m) === 0) return fail([`${pgStamp(m.now)} [1] FATAL:  could not write lock file "postmaster.pid": No space left on device`])
  if (made && made !== String(major)) return fail([`${pgStamp(m.now)} [1] FATAL:  database files are incompatible with server`, `${pgStamp(m.now)} [1] DETAIL:  The data directory was initialized by PostgreSQL version ${made}, which is not compatible with this version ${c.env.PG_VERSION}.`])
  if (made) {
    const base = readBase(m, c)
    return { m: base && !m.units['postgresql.service'] ? { ...m, orders: base.orders } : m, log: [...said(['', 'PostgreSQL Database directory appears to contain a database; Skipping initialization', '']), ...start(m.now + 300)], up: up(m.now + 400) }
  }
  const { POSTGRES_USER: user = 'postgres', POSTGRES_DB: name = user, POSTGRES_PASSWORD: password = '', POSTGRES_HOST_AUTH_METHOD: method } = c.env
  if (!password && method !== 'trust') return fail(['Error: Database is uninitialized and superuser password is not specified.', '       You must specify POSTGRES_PASSWORD to a non-empty value for the', '       superuser. For example, "-e POSTGRES_PASSWORD=password" on "docker run".'])
  const fresh = writeBase(m, c.id, { user, password, name, orders: 0 })
  return { m: fresh, log: [...said(['The files belonging to this database system will be owned by user "postgres".', 'This user must also own the server process.', '', 'fixing permissions on existing directory /var/lib/postgresql ... ok', 'creating subdirectories ... ok', 'performing post-bootstrap initialization ... ok', '', 'PostgreSQL init process complete; ready for start up.', '']), ...start(m.now + 2100)], up: up(m.now + 2400) }
}

// ---------- Python ----------

const STDLIB = new Set('os sys re json time math random logging datetime pathlib subprocess threading socket signal http urllib smtplib email uuid hashlib functools itertools collections typing dataclasses asyncio contextlib shutil tempfile csv io string decimal base64 secrets sqlite3 traceback argparse enum abc'.split(' '))

/** Пройти по import до первого модуля, которого нет. В ошибке Python он всегда в самом низу. */
function missingModule(disk: Disk, path: string, root: string, site: string, seen = new Set<string>()): string[] | null {
  const node = disk[path]
  if (node?.kind !== 'file' || seen.has(path)) return null
  seen.add(path)
  for (const [index, line] of node.text.split('\n').entries()) {
    const name = /^import\s+([\w.]+)/.exec(line)?.[1] ?? /^from\s+([\w.]+)\s+import\s/.exec(line)?.[1]
    if (!name) continue
    const [top = ''] = name.split('.')
    const frame = [`  File "${path}", line ${index + 1}, in <module>`, `    ${line.trim()}`]
    const local = `${root}/${name.replaceAll('.', '/')}`
    if (disk[`${local}.py`]) {
      const deeper = missingModule(disk, `${local}.py`, root, site, seen)
      if (deeper) return [...frame, ...deeper]
    } else if (disk[`${root}/${top}`] && !disk[local]) return [...frame, `ModuleNotFoundError: No module named '${name}'`]
    else if (!STDLIB.has(top) && !disk[local] && !disk[`${site}/${top}`]) return [...frame, `ModuleNotFoundError: No module named '${top}'`]
  }
  return null
}

function pythonScript(m: Machine, c: Container, inner: Machine, words: string[]): Life {
  const script = words.slice(1).find((word) => !word.startsWith('-'))!
  const path = script.startsWith('/') ? script : `${c.workdir === '/' ? '' : c.workdir}/${script}`
  const trouble = missingModule(inner.disk, path, path.slice(0, path.lastIndexOf('/')), sitePackages(c.env.PYTHON_VERSION ?? '3.14'))
  if (trouble) return { m, log: said(['Traceback (most recent call last):', ...trouble], true), exit: 1 }
  const program = programFor(`python3 ${path}`)
  if (!program && inner.disk[path]) return { m, log: said([`тренажёр: выполнить ${script} здесь нельзя, внутри контейнера работают только app.py и worker.py магазина`], true), exit: 1 }
  // Порты меньше 1024 внутри контейнера открыты всем, даже не root.
  const user = Number(inner.vars.PORT) < 1024 ? 'root' : inner.user
  const started = program?.start(inner, { user, env: inner.vars, cwd: c.workdir, command: `python3 ${path}` }) ?? { ok: false, log: [`${words[0]}: can't open file '${path}': [Errno 2] No such file or directory`], status: '2' }
  const log = said(started.log.map((line) => line.replace(/^\/usr\/bin\/python3:/, `${words[0]}:`)), !started.ok)
  if (!started.ok) return { m, log, exit: Number.parseInt(started.status ?? '1', 10) || 1 }
  return { m, log, up: { listen: started.ports ?? [], running: { program: path.endsWith('worker.py') ? 'worker' : 'api', ...started.running }, cpu: started.cpu ?? 0.1, mem: started.mem ?? 30 } }
}

// ---------- выбор ----------

const HELLO = ['', 'Hello from Docker!', 'This message shows that your installation appears to be working correctly.', '', 'тренажёр: дальше настоящий hello-world рассказывает, как всё прошло: клиент docker попросил демона, демон скачал образ, запустил из него контейнер, а тот напечатал этот текст и закончился.', '']

export function startInside(m: Machine, id: string): Life {
  const c = containerById(m, id)!
  const inner = innerOf(m, c)
  if (!inner) return { m, log: [], broken: { text: `unable to find user ${c.user.split(':')[0]}: no matching entries in passwd file`, code: 125 } }
  const image = imageOf(m, c)
  let words = c.argv
  if (/docker-entrypoint\.sh$/.test(words[0] ?? '')) words = words.slice(1)
  if (/(^|\/)(tini|dumb-init)$/.test(words[0] ?? '')) words = words.slice(words[1] === '--' ? 2 : 1)
  // CMD строкой, а не списком: программу запускает оболочка.
  const wrapped = /(^|\/)(ba)?sh$/.test(words[0] ?? '') && words[1] === '-c' && !/[|;&<>]/.test(words[2] ?? '') ? words[2]!.trim().replace(/^exec\s+/, '').split(/\s+/).map((word) => word.replace(/^["']|["']$/g, '')) : null
  const line = wrapped ?? words
  const name = (line[0] ?? '').replace(/^.*\//, '')
  if (!name || (!hasTool(image, filesOf(m, c), name) && !inner.disk[line[0]!])) return { m, log: [], broken: { text: noFile(line[0] ?? ''), code: 127 } }

  if (name === 'nginx') return nginx(m, c, line.join(' '))
  if (name === 'postgres') return postgres(m, c)
  if (name === 'redis-server') return { m, log: said([`1:C ${redisStamp(m.now)} * oO0OoO0OoO0Oo Redis is starting oO0OoO0OoO0Oo`, `1:C ${redisStamp(m.now)} * Redis version=${c.env.REDIS_VERSION}, bits=64, commit=00000000, modified=0, pid=1, just started`, `1:M ${redisStamp(m.now + 1)} * Server initialized`, `1:M ${redisStamp(m.now + 1)} * Ready to accept connections tcp`]), up: { listen: [tcp(6379)], running: { program: 'redis' }, cpu: 0.18, mem: 4.7 } }
  if (name === 'hello') return { m, log: said(HELLO), exit: 0 }
  if (name === 'python' || name === 'python3') {
    if (line[1] === '-m' && line[2] === 'http.server') return { m, log: [], up: { listen: [tcp(Number(line[3] ?? 8000))], running: { program: 'files' }, cpu: 0.02, mem: 19.1 } }
    if (line.slice(1).some((word) => word.endsWith('.py'))) return pythonScript(m, c, inner, line)
  }
  if ((name === 'sleep' && line[1] === 'infinity') || (name === 'tail' && line.includes('/dev/null'))) return { m, log: [], up: { listen: [], running: { program: 'sleep' }, cpu: 0, mem: 0.6 } }
  if (name === 'sleep') return { m, log: [], up: { listen: [], running: { program: 'sleep', until: String(m.now + (Number.parseFloat(line[1] ?? '0') || 0) * 1000) }, cpu: 0, mem: 0.6 } }
  // Оболочке или интерпретатору без терминала читать нечего: они сразу заканчиваются, и контейнер вместе с ними.
  if (line.length === 1 && ['sh', 'bash', 'python', 'python3', 'node', 'psql'].includes(name)) return { m, log: [], exit: 0 }
  const done = execInside(m, id, wrapped ? words : line, { stdin: null, tty: false })
  const lines = (text = '') => (text === '' ? [] : text.replace(/\n$/, '').split('\n'))
  return { m: done.m ?? m, log: [...said(lines(done.err), true), ...said(lines(done.out))], exit: done.code ?? 0 }
}

/** Умеет ли главный процесс закончиться по просьбе. Первый процесс без своего обработчика SIGTERM просто не замечает. */
export const isPolite = (c: Container) => ['nginx', 'postgres', 'redis'].includes(c.running?.program ?? '') && !/(^|\/)(ba)?sh$/.test(c.argv[0] ?? '')
export const farewell = (c: Container, at: number) => (c.running?.program === 'postgres' ? said([`${pgStamp(at)} [1] LOG:  received fast shutdown request`, `${pgStamp(at + 40)} [1] LOG:  database system is shut down`], true) : c.running?.program === 'nginx' ? said([`${errorStamp(at)} [notice] 1#1: signal 3 (SIGQUIT) received, shutting down`], true) : [])
