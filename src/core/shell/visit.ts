import { freeSpace } from './fs'
import { reachBase, readBase, type Base } from './docker/db'
import { tick } from './docker/engine'
import { errorPage, throughNginx } from './docker/front'
import { isReady, publishedAt } from './docker/net'
import { askContainer } from './docker/serve'
import { sitesOf } from './programs/nginx'
import { versionIn } from './programs/shop'
import { answerApi, SHOP } from './shop'
import { isUp } from './systemd'
import type { Machine } from './types'

/**
 * Запрос к магазину: от покупателя через экран, nginx и api до базы. Им пользуются curl, картинка сервера
 * и проверки поломок, поэтому «работает» означает одно и то же везде. Если порт сервера проброшен в контейнер,
 * запрос идёт туда и дальше по сети контейнеров.
 */
export interface Hop {
  node: 'firewall' | 'nginx' | 'api' | 'db'
  ok: boolean
  /** Что здесь случилось, по-русски и коротко: для картинки. */
  note: string
}
export interface Visit {
  /** null - до ответа не дошло. */
  status: number | null
  /** refused - порт закрыт, reset - порт проброшен, но внутри контейнера его никто не слушает. */
  failure?: 'refused' | 'timeout' | 'expired' | 'reset'
  body: string
  type: string
  /** Кто ответил: nginx/1.24.0 (Ubuntu) или сам api. */
  server: string
  location?: string
  hops: Hop[]
  /** Сервер после запроса: строки в журналах, новый заказ. */
  m: Machine
}
export interface Ask {
  scheme?: 'http' | 'https'
  host?: string
  port?: number
  method?: string
  path?: string
  /** outside - покупатель из интернета, inside - curl с самого сервера. */
  from?: 'outside' | 'inside'
  /** curl -k: не проверять сертификат. */
  insecure?: boolean
}

const NGINX = 'nginx/1.24.0 (Ubuntu)'
export { errorPage }

/** Последняя строка ошибки, которую api пишет, когда не достучался до базы. null - база отвечает. */
export function dbTrouble(m: Machine, url: string): string | null {
  const base = reachBase(
    url,
    (host) => (/^\d+(\.\d+){3}$/.test(host) ? host : host === 'localhost' ? '127.0.0.1' : (m.dns[host] ?? null)),
    (ip, port): Base | 'refused' => {
      if (ip === '127.0.0.1' && port === 5432 && isUp(m, 'postgresql')) return { ...SHOP.database, orders: m.orders }
      const door = ip === '127.0.0.1' || ip === m.ip ? publishedAt(m, port, true) : null
      return (door && isReady(m, door.container) && readBase(m, door.container)) || 'refused'
    },
  )
  return typeof base === 'string' ? base : null
}

const append = (m: Machine, path: string, line: string): Machine => {
  const node = m.disk[path]
  return node?.kind === 'file' && freeSpace(m) > 0 ? { ...m, disk: { ...m.disk, [path]: { ...node, text: `${node.text}${line}\n`, size: node.size === undefined ? undefined : node.size + line.length + 1, mtime: m.now } } } : m
}

type Direct = Omit<Visit, 'location'> & { location?: string }

/** Запрос прямо к тому, кто держит порт: к программе сервера или к контейнеру, которому порт отдан. */
function toPort(m: Machine, port: number, local: boolean, ask: Required<Pick<Ask, 'scheme' | 'host' | 'method' | 'path' | 'insecure'>>): Direct {
  const { method, path } = ask
  const door = publishedAt(m, port, local)
  if (door) {
    const outside = { client: local ? '172.17.0.1' : '198.51.100.77', agent: local ? 'curl/8.5.0' : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    const reply = askContainer(m, door.container, door.inner, door.container.networks.includes('host') && local, { ...ask, ...outside })
    // Соединение примет сам Docker, а внутри его никто не ждёт: оно обрывается, а не отклоняется.
    return reply.failure === 'refused' ? { ...reply, failure: 'reset' } : reply
  }
  const proc = m.procs.find((item) => !item.container && item.ports.some((open) => open.port === port && open.proto === 'tcp' && (local || open.ip !== '127.0.0.1')))
  if (!proc) return { status: null, failure: 'refused', body: '', type: '', server: '', hops: [{ node: 'api', ok: false, note: `на порту ${port} никто не отвечает` }], m }
  const running = (proc.unit ? m.units[proc.unit]?.running : undefined) ?? proc.running
  const version = running?.version ?? versionIn(proc.command)
  if (!/app\.py/.test(proc.command)) return { status: 200, body: `${proc.command.split('/').at(-1)}\n`, type: 'text/plain', server: '', hops: [{ node: 'api', ok: true, note: `отвечает ${proc.command.split(/[\s/]+/).at(-1)}` }], m }
  const trouble = dbTrouble(m, running?.database ?? `postgresql://${SHOP.database.user}:${SHOP.database.password}@localhost:5432/${SHOP.database.name}`)
  const answer = answerApi({ version, dbError: trouble, diskFull: freeSpace(m) === 0, orders: m.orders }, method, path)
  let next = m
  if (answer.log.length > 0) next = { ...next, journal: [...next.journal, ...answer.log.map((text) => ({ at: m.now, unit: proc.unit, who: `python3[${proc.pid}]`, text, level: 'err' as const }))].slice(-1500) }
  if (answer.saved) next = { ...next, orders: m.orders + 1 }
  const full = answer.status === 500 && !trouble
  return {
    status: answer.status,
    body: answer.body,
    type: answer.type,
    server: 'BaseHTTP/0.6 Python/3.12.3',
    hops: [
      { node: 'api', ok: answer.status < 500 || trouble !== null || full, note: `версия ${version}` },
      { node: 'db', ok: !trouble && !full, note: trouble ? 'api до неё не достучался' : full ? 'не может записать: место кончилось' : 'отвечает' },
    ],
    m: next,
  }
}

export function visit(start: Machine, ask: Ask = {}): Visit {
  const m = tick(start)
  const { scheme = 'https', host = SHOP.domain, method = 'GET', path = '/', from = 'outside', insecure = false } = ask
  const port = ask.port ?? (scheme === 'https' ? 443 : 80)
  const lost = (failure: NonNullable<Visit['failure']>, hop: Hop): Visit => ({ status: null, failure, body: '', type: '', server: '', hops: [hop], m })
  // Проброшенный порт контейнера экран не закрывает: Docker разворачивает такие пакеты раньше, чем их увидит ufw.
  const door = publishedAt(m, port, from === 'inside')
  if (from === 'outside' && m.firewall.on && !m.firewall.allow.includes(port) && !door) return lost('timeout', { node: 'firewall', ok: false, note: `порт ${port} закрыт экраном` })

  const front = m.procs.find((proc) => proc.unit === 'nginx.service')
  const request = { scheme, host, method, path, insecure }
  if (!front?.ports.some((item) => item.port === port)) {
    const direct = toPort(m, port, from === 'inside', request)
    if (direct.status === null && direct.failure === 'refused') return lost('refused', { node: 'nginx', ok: false, note: front ? `nginx не слушает порт ${port}` : m.docker ? `на порту ${port} никого нет` : 'nginx не запущен' })
    return direct
  }
  const result = throughNginx(
    m,
    {
      sites: sitesOf(m.units['nginx.service']?.running),
      server: NGINX,
      disk: m,
      user: 'www-data',
      pid: front.pid,
      tail: '',
      pass: (_to, inner) => {
        const reply = toPort(m, inner, true, { ...request, scheme: 'http' })
        return { ...reply, ...(reply.status === null && { why: 'refused' as const }) }
      },
    },
    { ...request, port, client: from === 'outside' ? '198.51.100.77' : '127.0.0.1', agent: from === 'outside' ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' : 'curl/8.5.0' },
  )
  const { access, error, ...answer } = result
  const noted = error ? append(result.m, '/var/log/nginx/error.log', error) : result.m
  return { ...answer, server: result.status === null ? '' : NGINX, m: access ? append(noted, '/var/log/nginx/access.log', access) : noted }
}

/** Короткие вопросы для проверок поломок. Сам сервер они не меняют. */
export const pageOpens = (m: Machine) => visit(m).status === 200
export const catalogOpens = (m: Machine) => visit(m, { path: '/api/products' }).status === 200
export const orderSaves = (m: Machine) => visit(m, { path: '/api/orders', method: 'POST' }).status === 201
