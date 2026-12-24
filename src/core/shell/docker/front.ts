import { allowed, find, isError } from '../fs'
import type { Site } from '../programs/nginx'
import type { Machine } from '../types'
import type { Hop } from '../visit'

/** Как nginx отвечает на запрос: одинаково на самом сервере и внутри контейнера. Куда писать журнал, решает хозяин. */

export interface Asked {
  scheme: 'http' | 'https'
  host: string
  port: number
  method: string
  path: string
  /** curl -k: не проверять сертификат. */
  insecure: boolean
  /** Адрес и программа того, кто спрашивает: они попадут в журнал. */
  client: string
  agent: string
}

/** Что ответил тот, кому nginx передал запрос. status null - не ответил, why - почему. */
export interface Passed {
  status: number | null
  why?: 'refused' | 'unreachable' | 'timeout'
  body: string
  type: string
  hops: Hop[]
  m: Machine
}

export interface Front {
  sites: Site[]
  /** nginx/1.24.0 (Ubuntu) */
  server: string
  /** Чей диск он видит и от чьего имени читает страницы. */
  disk: Machine
  user: string
  pid: number
  /** Официальный образ дописывает в журнал ещё одно поле. */
  tail: string
  pass: (host: string, port: number) => Passed
}

export interface Through {
  status: number | null
  failure?: 'expired'
  body: string
  type: string
  location?: string
  hops: Hop[]
  m: Machine
  /** Строки для журналов: кто приходил и что пошло не так. */
  access?: string
  error?: string
}

const TITLES: Record<number, string> = { 301: 'Moved Permanently', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error', 502: 'Bad Gateway', 504: 'Gateway Time-out' }
export const errorPage = (status: number, title: string, server = 'nginx/1.24.0 (Ubuntu)') => `<html>\r\n<head><title>${status} ${title}</title></head>\r\n<body>\r\n<center><h1>${status} ${title}</h1></center>\r\n<hr><center>${server}</center>\r\n</body>\r\n</html>\r\n`

const pad = (value: number) => String(value).padStart(2, '0')
/** 2027/03/16 10:15:04 - так начинаются строки error.log. */
export const errorStamp = (at: number) => {
  const date = new Date(at)
  return `${date.getUTCFullYear()}/${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
}
/** 16/Mar/2027:10:15:04 +0000 - а так access.log. */
const accessStamp = (at: number) => {
  const [, day = '', month = '', year = '', time = ''] = /(\d\d) (\w{3}) (\d{4}) (\S+)/.exec(new Date(at).toUTCString()) ?? []
  return `${day}/${month}/${year}:${time} +0000`
}

const REASON = {
  refused: 'connect() failed (111: Connection refused)',
  unreachable: 'connect() failed (113: Host is unreachable)',
  timeout: 'upstream timed out (110: Operation timed out)',
}

function pickSite(sites: Site[], port: number, host: string): Site | undefined {
  const here = sites.filter((site) => site.listen.some((item) => item.port === port))
  return here.find((site) => site.names.includes(host)) ?? here[0]
}

export function throughNginx(m: Machine, front: Front, ask: Asked): Through {
  const { host, port, method, path } = ask
  const site = pickSite(front.sites, port, host)
  const secure = site?.listen.find((item) => item.port === port)?.ssl ?? false
  if (secure && site?.until !== undefined && site.until < m.now && !ask.insecure) return { status: null, failure: 'expired', body: '', type: '', hops: [{ node: 'nginx', ok: false, note: 'сертификат просрочен' }], m }

  const finish = (status: number, body: string, type: string, hops: Hop[], next = m, more: Partial<Through> = {}): Through => {
    const size = new TextEncoder().encode(body).length
    return { status, body, type, hops, m: next, access: `${ask.client} - - [${accessStamp(m.now)}] "${method} ${path} HTTP/1.1" ${status} ${size} "-" "${ask.agent}"${front.tail}`, ...more }
  }
  const page = (status: number, hops: Hop[], next = m, more: Partial<Through> = {}) => finish(status, errorPage(status, TITLES[status] ?? '', front.server), 'text/html', hops, next, more)
  if (!site) return page(404, [{ node: 'nginx', ok: false, note: 'нет сайта для этого порта' }])
  if (site.redirect) return page(301, [{ node: 'nginx', ok: true, note: 'отправляет на https' }], m, { location: site.redirect.replaceAll('$host', host).replaceAll('$request_uri', path) })

  const clean = path.split('?')[0]!
  const place = site.locations.filter((item) => clean.startsWith(item.path.replace(/^\^~\s*/, ''))).sort((a, b) => b.path.length - a.path.length)[0]
  if (place?.proxy) {
    const [, to = '', given = '80'] = /^https?:\/\/([^:/]+)(?::(\d+))?/.exec(place.proxy) ?? []
    // Программа на самом сервере зовётся портом, а в контейнере у неё есть имя.
    const target = /^[\d.]+$|^localhost$/.test(to) ? `порт ${given}` : `${to}:${given}`
    const inner = front.pass(to, Number(given))
    if (inner.status !== null) return finish(inner.status, inner.body, inner.type, [{ node: 'nginx', ok: true, note: `отдал запрос на ${target}` }, ...inner.hops], inner.m)
    const why = inner.why ?? 'refused'
    const error = `${errorStamp(m.now)} [error] ${front.pid}#${front.pid}: *${m.nextPid} ${REASON[why]} while connecting to upstream, client: ${ask.client}, server: ${site.names[0] ?? '_'}, request: "${method} ${path} HTTP/1.1", upstream: "${place.proxy.replace(/\/$/, '')}${path}", host: "${host}"`
    return page(why === 'timeout' ? 504 : 502, [{ node: 'nginx', ok: true, note: 'живой, но дальше его не пускают' }, { node: 'api', ok: false, note: target.startsWith('порт') ? `на ${target.replace('порт', 'порту')} никто не отвечает` : `${target} не отвечает` }], m, { error })
  }
  const root = place?.root ?? site.root ?? '/usr/share/nginx/html'
  const found = find(front.disk, `${root}${clean === '/' ? '/index.html' : clean}`, front.user)
  if (isError(found)) return page(found === 'EACCES' ? 403 : 404, [{ node: 'nginx', ok: false, note: found === 'EACCES' ? 'нет права прочитать страницу' : 'такой страницы нет' }])
  if (found.node.kind !== 'file' || !allowed(front.disk, front.user, found.node, 'r')) return page(403, [{ node: 'nginx', ok: false, note: 'нет права прочитать страницу' }])
  return finish(200, found.node.text, 'text/html', [{ node: 'nginx', ok: true, note: 'отдал страницу с диска' }])
}
