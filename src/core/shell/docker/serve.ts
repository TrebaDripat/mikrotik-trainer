import { freeSpace } from '../fs'
import { NGINX_MAIN } from '../machine'
import { NGINX_CONF, readSites, type Site } from '../programs/nginx'
import { answerApi } from '../shop'
import { isUp } from '../systemd'
import type { Machine, Port } from '../types'
import type { Hop, Visit } from '../visit'
import { reachBase, readBase, writeBase, type Base } from './db'
import { throughNginx, type Asked, type Passed } from './front'
import { innerOf } from './inner'
import { isReady, knock, resolveFrom } from './net'
import { writeLog } from './state'
import type { Container } from './types'

/** Запрос к программе внутри контейнера и дальше по его сети: web отдаёт его api, api идёт в базу. */
export type Reply = Omit<Visit, 'location'> & { location?: string }
export type Request = Omit<Asked, 'port'>

const lost = (m: Machine, node: Hop['node'], failure: NonNullable<Visit['failure']>, note: string): Reply => ({ status: null, failure, body: '', type: '', server: '', hops: [{ node, ok: false, note }], m })

/** База, до которой дотянулся контейнер, и сам её контейнер: туда же ляжет новый заказ. */
function baseFor(m: Machine, c: Container, url: string): { base: Base | string; home: Container | null } {
  let home: Container | null = null
  const base = reachBase(
    url,
    (host) => resolveFrom(m, c, host),
    (ip, port) => {
      const door = knock(m, c, ip, port)
      if (door === 'server') return port === 5432 && isUp(m, 'postgresql') ? 'refused' : 'closed'
      if (typeof door === 'string') return door === 'refused' ? 'refused' : 'timeout'
      home = door.to
      return (door.to.running?.program === 'postgres' && readBase(m, door.to)) || 'closed'
    },
  )
  return { base, home }
}

function fromApi(m: Machine, c: Container, ask: Request): Reply {
  const version = c.running?.version ?? '?'
  const { base, home } = baseFor(m, c, c.running?.database ?? '')
  const trouble = typeof base === 'string' ? base : null
  const orders = typeof base === 'string' ? 0 : base.orders
  const answer = answerApi({ version, dbError: trouble, diskFull: freeSpace(m) === 0, orders }, ask.method, ask.path)
  let next = writeLog(m, c.id, answer.log.map((text) => ({ text, err: true })))
  if (answer.saved && home && typeof base !== 'string') next = writeBase(next, home.id, { ...base, orders: orders + 1 })
  const full = answer.status === 500 && !trouble
  return {
    status: answer.status,
    body: answer.body,
    type: answer.type,
    server: `BaseHTTP/0.6 Python/${c.env.PYTHON_VERSION ?? '3'}`,
    hops: [
      { node: 'api', ok: answer.status < 500 || trouble !== null || full, note: `версия ${version}` },
      { node: 'db', ok: !trouble && !full, note: trouble ? 'api до неё не достучался' : full ? 'не может записать: место кончилось' : 'отвечает' },
    ],
    m: next,
  }
}

/** Куда nginx из контейнера передаёт запрос. Имя он узнал при запуске: пропал контейнер - пропал и адрес. */
function passOn(m: Machine, c: Container, host: string, port: number, ask: Request): Passed {
  const ip = resolveFrom(m, c, host)
  const door = ip ? knock(m, c, ip, port) : 'unreachable'
  const silent = (why: Passed['why']): Passed => ({ status: null, why, body: '', type: '', hops: [], m })
  if (door === 'server') return silent('refused')
  if (typeof door === 'string') return silent(door)
  const reply = askContainer(m, door.to, door.port, door.to.id === c.id, { ...ask, scheme: 'http', client: Object.values(c.ips)[0] ?? '127.0.0.1', agent: 'nginx' })
  return reply.status === null ? silent('refused') : reply
}

/** near - спрашивают изнутри самого контейнера: тогда виден и тот, кто слушает только 127.0.0.1. */
export function askContainer(m: Machine, c: Container, port: number, near: boolean, ask: Request): Reply {
  const kind = c.running?.program
  if (!isReady(m, c) || !c.listen.some((item) => item.port === port && item.proto === 'tcp' && (near || item.ip !== '127.0.0.1'))) return lost(m, kind === 'nginx' ? 'nginx' : 'api', 'refused', `в контейнере ${c.name} порт ${port} никто не слушает`)
  if (kind === 'nginx') {
    const server = `nginx/${c.running?.version}`
    const disk = innerOf(m, c, 'root')!
    const result = throughNginx(m, { sites: JSON.parse(c.running?.sites ?? '[]') as Site[], server, disk, user: 'nginx', pid: 29, tail: ' "-"', pass: (host, to) => passOn(m, c, host, to, ask) }, { ...ask, port })
    const lines = [...(result.error ? [{ text: result.error, err: true }] : []), ...(result.access ? [{ text: result.access, err: false }] : [])]
    return { ...result, server, m: writeLog(result.m, c.id, lines) }
  }
  if (kind === 'api') return fromApi(m, c, ask)
  if (kind === 'files') return { status: 200, body: '<!DOCTYPE HTML>\n<title>Directory listing for /</title>\n', type: 'text/html', server: `SimpleHTTP/0.6 Python/${c.env.PYTHON_VERSION ?? '3'}`, hops: [{ node: 'api', ok: true, note: `отвечает контейнер ${c.name}` }], m }
  // База и Redis говорят не на HTTP: соединение примут и сразу бросят.
  return lost(m, 'api', 'reset', `контейнер ${c.name} отвечает не как сайт`)
}

/**
 * Настройки nginx внутри контейнера. Официальный образ держит сайты в conf.d, а разбирает их тот же читатель, что и на сервере.
 * Имена, которым он передаёт запросы, nginx узнаёт сразу при запуске: нет такого соседа - не стартует и он.
 */
export function sitesInside(m: Machine, c: Container): Site[] | string {
  const inner = innerOf(m, c, 'root')!
  const files = Object.entries(inner.disk).filter(([path]) => /^\/etc\/nginx\/conf\.d\/[^/]+\.conf$/.test(path))
  const root = inner.disk['/']!
  const disk = { ...inner.disk, [NGINX_CONF]: { ...root, kind: 'file' as const, text: NGINX_MAIN }, '/etc/nginx/sites-enabled': root, ...Object.fromEntries(files.map(([path, node]) => [path.replace('/conf.d/', '/sites-enabled/'), node])) }
  const sites = readSites({ ...inner, disk })
  if (typeof sites === 'string') return sites.replaceAll('/etc/nginx/sites-enabled/', '/etc/nginx/conf.d/')
  for (const [path, node] of files) {
    const lines = node.kind === 'file' ? node.text.split('\n') : []
    for (const [index, line] of lines.entries()) {
      const host = /^\s*proxy_pass\s+https?:\/\/([^:/;\s]+)/.exec(line)?.[1]
      if (host && !resolveFrom(m, c, host)) return `host not found in upstream "${host}" in ${path}:${index + 1}`
    }
  }
  return sites
}

/** Какие порты займут эти сайты. */
export const portsIn = (sites: Site[]): Port[] => [...new Set(sites.flatMap((site) => site.listen.map((item) => item.port)))].map((port) => ({ proto: 'tcp', ip: '0.0.0.0', port }))

/** curl, wget и проверка здоровья изнутри контейнера. noname - такого имени оттуда не видно. */
export function askFrom(m: Machine, c: Container, { port, ...ask }: Omit<Asked, 'client' | 'agent'>, agent: string): Reply | 'noname' {
  const ip = resolveFrom(m, c, ask.host)
  if (!ip) return 'noname'
  const door = knock(m, c, ip, port)
  if (door === 'server') return lost(m, 'nginx', 'refused', 'на сервере эта дверь закрыта')
  if (typeof door === 'string') return lost(m, 'api', door === 'refused' ? 'refused' : 'timeout', `${ask.host}:${port} не отвечает`)
  return askContainer(m, door.to, door.port, door.to.id === c.id, { ...ask, client: door.to.id === c.id ? '127.0.0.1' : (Object.values(c.ips)[0] ?? '127.0.0.1'), agent })
}
