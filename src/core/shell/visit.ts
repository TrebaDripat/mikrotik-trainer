import { allowed, find, freeSpace, isError, readFile } from './fs'
import { sitesOf, type Site } from './programs/nginx'
import { versionIn } from './programs/shop'
import { answerApi, SHOP } from './shop'
import { isUp } from './systemd'
import type { Machine } from './types'

/**
 * Запрос к магазину: от покупателя через экран, nginx и api до базы. Им пользуются curl, картинка сервера
 * и проверки поломок, поэтому «работает» означает одно и то же везде.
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
  failure?: 'refused' | 'timeout' | 'expired'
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
export const errorPage = (status: number, title: string) => `<html>\r\n<head><title>${status} ${title}</title></head>\r\n<body>\r\n<center><h1>${status} ${title}</h1></center>\r\n<hr><center>${NGINX}</center>\r\n</body>\r\n</html>\r\n`
const TITLES: Record<number, string> = { 301: 'Moved Permanently', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error', 502: 'Bad Gateway', 504: 'Gateway Time-out' }

/** Сертификат на учебном сервере - текст со строкой notAfter. */
export function certUntil(m: Machine, path: string): number | null {
  const file = readFile(m, path, 'root')
  const match = isError(file) ? null : /notAfter=(.+)/.exec(file.text)
  return match ? Date.parse(match[1]!) : null
}

/** Последняя строка ошибки, которую api пишет, когда не достучался до базы. null - база отвечает. */
export function dbTrouble(m: Machine, url: string): string | null {
  const parsed = /^postgres(?:ql)?:\/\/([^:]+):([^@]*)@([^:/]+)(?::(\d+))?\/(\w+)/.exec(url)
  if (!parsed) return `psycopg.ProgrammingError: missing "=" after "${url}" in connection info string`
  const [, user = '', password = '', host = '', port = '5432', name = ''] = parsed
  const ip = host === 'localhost' ? '127.0.0.1' : (m.dns[host] ?? host)
  if (!/^\d+(\.\d+){3}$/.test(ip)) return `psycopg.OperationalError: [Errno -2] Name or service not known`
  const answers = ip === '127.0.0.1' && port === '5432' && isUp(m, 'postgresql')
  if (!answers) return `psycopg.OperationalError: connection failed: connection to server at "${ip}", port ${port} failed: Connection refused`
  if (user !== SHOP.database.user || password !== SHOP.database.password) return `psycopg.OperationalError: connection failed: connection to server at "${ip}", port ${port} failed: FATAL:  password authentication failed for user "${user}"`
  return name === SHOP.database.name ? null : `psycopg.OperationalError: connection failed: connection to server at "${ip}", port ${port} failed: FATAL:  database "${name}" does not exist`
}

const append = (m: Machine, path: string, line: string): Machine => {
  const node = m.disk[path]
  return node?.kind === 'file' && freeSpace(m) > 0 ? { ...m, disk: { ...m.disk, [path]: { ...node, text: `${node.text}${line}\n`, size: node.size === undefined ? undefined : node.size + line.length + 1, mtime: m.now } } } : m
}

/** Запрос прямо к программе на порту: api или что-то ещё. */
function toPort(m: Machine, port: number, local: boolean, method: string, path: string): Omit<Visit, 'hops'> & { hops: Hop[] } {
  const proc = m.procs.find((item) => item.ports.some((open) => open.port === port && open.proto === 'tcp' && (local || open.ip !== '127.0.0.1')))
  if (!proc) return { status: null, failure: 'refused', body: '', type: '', server: '', hops: [{ node: 'api', ok: false, note: `на порту ${port} никто не отвечает` }], m }
  const running = proc.unit ? m.units[proc.unit]?.running : undefined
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

function pickSite(sites: Site[], port: number, host: string): Site | undefined {
  const here = sites.filter((site) => site.listen.some((item) => item.port === port))
  return here.find((site) => site.names.includes(host)) ?? here[0]
}

export function visit(m: Machine, ask: Ask = {}): Visit {
  const { scheme = 'https', host = SHOP.domain, method = 'GET', path = '/', from = 'outside', insecure = false } = ask
  const port = ask.port ?? (scheme === 'https' ? 443 : 80)
  const hops: Hop[] = []
  const lost = (failure: NonNullable<Visit['failure']>, hop: Hop): Visit => ({ status: null, failure, body: '', type: '', server: '', hops: [...hops, hop], m })
  if (from === 'outside' && m.firewall.on && !m.firewall.allow.includes(port)) return lost('timeout', { node: 'firewall', ok: false, note: `порт ${port} закрыт экраном` })

  const front = m.procs.find((proc) => proc.unit === 'nginx.service')
  if (!front?.ports.some((item) => item.port === port)) {
    const direct = toPort(m, port, from === 'inside', method, path)
    if (direct.status === null) return lost('refused', { node: 'nginx', ok: false, note: front ? `nginx не слушает порт ${port}` : 'nginx не запущен' })
    return { ...direct, hops: [...hops, ...direct.hops] }
  }
  const site = pickSite(sitesOf(m.units['nginx.service']?.running), port, host)
  const secure = site?.listen.find((item) => item.port === port)?.ssl ?? false
  if (secure && site?.cert) {
    const until = certUntil(m, site.cert)
    if (until !== null && until < m.now && !insecure) return lost('expired', { node: 'nginx', ok: false, note: 'сертификат просрочен' })
  }

  const finish = (status: number, body: string, type: string, extra: Hop[], next = m, location?: string): Visit => {
    const size = new TextEncoder().encode(body).length
    const at = new Date(m.now).toUTCString()
    const [, day = '', month = '', year = '', time = ''] = /(\d\d) (\w{3}) (\d{4}) (\S+)/.exec(at) ?? []
    const client = from === 'outside' ? '198.51.100.77' : '127.0.0.1'
    const line = `${client} - - [${day}/${month}/${year}:${time} +0000] "${method} ${path} HTTP/1.1" ${status} ${size} "-" "${from === 'outside' ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' : 'curl/8.5.0'}"`
    return { status, body, type, server: NGINX, location, hops: [...hops, ...extra], m: append(next, '/var/log/nginx/access.log', line) }
  }
  const page = (status: number, extra: Hop[], next = m) => finish(status, errorPage(status, TITLES[status] ?? ''), 'text/html', extra, next)
  if (!site) return page(404, [{ node: 'nginx', ok: false, note: 'нет сайта для этого порта' }])
  if (site.redirect) return { ...page(301, [{ node: 'nginx', ok: true, note: 'отправляет на https' }]), location: site.redirect.replaceAll('$host', host).replaceAll('$request_uri', path) }

  const clean = path.split('?')[0]!
  const place = site.locations.filter((item) => clean.startsWith(item.path.replace(/^\^~\s*/, ''))).sort((a, b) => b.path.length - a.path.length)[0]
  if (place?.proxy) {
    const target = /^https?:\/\/([^:/]+)(?::(\d+))?/.exec(place.proxy)
    const inner = toPort(m, Number(target?.[2] ?? 80), true, method, path)
    if (inner.status !== null) return { ...finish(inner.status, inner.body, inner.type, [{ node: 'nginx', ok: true, note: `отдал запрос на порт ${target?.[2] ?? 80}` }, ...inner.hops], inner.m) }
    const { minutes, hours, seconds, day, month, year } = { ...clockParts(m.now) }
    const text = `${year}/${month}/${day} ${hours}:${minutes}:${seconds} [error] ${front.pid}#${front.pid}: *${m.nextPid} connect() failed (111: Connection refused) while connecting to upstream, client: ${from === 'outside' ? '198.51.100.77' : '127.0.0.1'}, server: ${site.names[0] ?? '_'}, request: "${method} ${path} HTTP/1.1", upstream: "${place.proxy.replace(/\/$/, '')}${path}", host: "${host}"`
    return page(502, [{ node: 'nginx', ok: true, note: 'живой, но дальше его не пускают' }, { node: 'api', ok: false, note: `на порту ${target?.[2] ?? 80} никто не отвечает` }], append(m, '/var/log/nginx/error.log', text))
  }
  const root = place?.root ?? site.root ?? '/usr/share/nginx/html'
  const file = `${root}${clean === '/' ? '/index.html' : clean}`
  const found = find(m, file, 'www-data')
  if (isError(found)) return page(found === 'EACCES' ? 403 : 404, [{ node: 'nginx', ok: false, note: found === 'EACCES' ? 'нет права прочитать страницу' : 'такой страницы нет' }])
  if (found.node.kind !== 'file' || !allowed(m, 'www-data', found.node, 'r')) return page(403, [{ node: 'nginx', ok: false, note: 'нет права прочитать страницу' }])
  return finish(200, found.node.text, 'text/html', [{ node: 'nginx', ok: true, note: 'отдал страницу с диска' }])
}

const pad = (value: number) => String(value).padStart(2, '0')
function clockParts(at: number) {
  const date = new Date(at)
  return { year: date.getUTCFullYear(), month: pad(date.getUTCMonth() + 1), day: pad(date.getUTCDate()), hours: pad(date.getUTCHours()), minutes: pad(date.getUTCMinutes()), seconds: pad(date.getUTCSeconds()) }
}

/** Короткие вопросы для проверок поломок. Сам сервер они не меняют. */
export const pageOpens = (m: Machine) => visit(m).status === 200
export const catalogOpens = (m: Machine) => visit(m, { path: '/api/products' }).status === 200
export const orderSaves = (m: Machine) => visit(m, { path: '/api/orders', method: 'POST' }).status === 201
