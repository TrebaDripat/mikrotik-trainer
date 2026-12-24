import { childrenOf, exists, find, isError, textOf } from '../fs'
import type { Machine, Program, Started } from '../types'

/** Настройки nginx, которые понимает учебный сервер: порты, имя, папка сайта, proxy_pass и сертификат. */
export interface Location {
  path: string
  proxy?: string
  root?: string
}
export interface Site {
  listen: { port: number; ssl: boolean }[]
  names: string[]
  root?: string
  cert?: string
  key?: string
  /** До какого времени годен сертификат. Читается при запуске и reload: новый файл на диске nginx сам не заметит. */
  until?: number
  /** return 301 https://… */
  redirect?: string
  locations: Location[]
}

export const NGINX_CONF = '/etc/nginx/nginx.conf'
const SITES = '/etc/nginx/sites-enabled'
/** Отсюда берутся только файлы *.conf. */
const PARTS = '/etc/nginx/conf.d'

/** Сколько слов ждёт директива: от и до. Неизвестная директива - ошибка, как у настоящего nginx. */
const KNOWN: Record<string, [number, number]> = {
  listen: [1, 9], server_name: [1, 9], root: [1, 1], index: [1, 9], proxy_pass: [1, 1], proxy_set_header: [2, 2], proxy_read_timeout: [1, 1], proxy_connect_timeout: [1, 1],
  client_max_body_size: [1, 1], ssl_certificate: [1, 1], ssl_certificate_key: [1, 1], ssl_protocols: [1, 9], return: [1, 2], try_files: [2, 9], access_log: [1, 3], error_log: [1, 2],
  include: [1, 1], add_header: [2, 3], gzip: [1, 1], gzip_types: [1, 20], expires: [1, 2], error_page: [2, 9], user: [1, 2], worker_processes: [1, 1], pid: [1, 1], worker_connections: [1, 1],
  sendfile: [1, 1], tcp_nopush: [1, 1], types_hash_max_size: [1, 1], default_type: [1, 1], keepalive_timeout: [1, 2], server_tokens: [1, 1], allow: [1, 1], deny: [1, 1], autoindex: [1, 1],
}
const BLOCKS = ['server', 'location', 'http', 'events', 'upstream']

interface Directive {
  name: string
  args: string[]
  line: number
  body?: Directive[]
}

class NginxError extends Error {}

function parse(text: string, file: string): Directive[] {
  const tokens: { text: string; line: number }[] = []
  text.split('\n').forEach((raw, index) => {
    const line = raw.replace(/#.*$/, '')
    for (const [part] of line.matchAll(/[{};]|"[^"]*"|'[^']*'|[^\s{};"']+/g)) tokens.push({ text: part.replace(/^["']|["']$/g, ''), line: index + 1 })
  })
  const fail = (message: string, line: number): never => {
    throw new NginxError(`${message} in ${file}:${line}`)
  }
  let at = 0
  const block = (nested: boolean): Directive[] => {
    const list: Directive[] = []
    let words: string[] = []
    while (at < tokens.length) {
      const { text: part, line } = tokens[at++]!
      if (part === ';' || part === '{') {
        const [name = '', ...args] = words
        words = []
        if (name === '') fail(`unexpected "${part}"`, line)
        if (part === '{') {
          if (!BLOCKS.includes(name)) fail(`unknown directive "${name}"`, line)
          list.push({ name, args, line, body: block(true) })
          continue
        }
        const limits = KNOWN[name]
        if (!limits) {
          if (BLOCKS.includes(name)) fail(`directive "${name}" has no opening "{"`, line)
          fail(`unknown directive "${name}"`, line)
        }
        if (name === 'listen') {
          const odd = args.slice(1).find((word) => !['ssl', 'default_server', 'http2', 'reuseport'].includes(word))
          if (odd) fail(`invalid parameter "${odd}"`, line)
        }
        if (args.length < limits![0] || args.length > limits![1]) fail(`invalid number of arguments in "${name}" directive`, line)
        list.push({ name, args, line })
      } else if (part === '}') {
        if (words.length > 0 || !nested) fail('unexpected "}"', line)
        return list
      } else words.push(part)
    }
    const last = tokens.at(-1)?.line ?? 1
    if (words.length > 0) fail('unexpected end of file, expecting ";" or "}"', last)
    if (nested) fail('unexpected end of file, expecting "}"', last)
    return list
  }
  return block(false)
}

/** Сертификат на учебном сервере - текст со строкой notAfter. null - файла нет или это не сертификат. */
export function certUntil(m: Machine, path: string): number | null {
  const match = /notAfter=(.+)/.exec(textOf(m, path))
  return match ? Date.parse(match[1]!) : null
}

/** Прочитать настройки с диска. Строка - ошибка теми же словами, что у nginx -t. */
export function readSites(m: Machine): Site[] | string {
  try {
    const main = find(m, NGINX_CONF, 'root')
    if (isError(main)) return `open() "${NGINX_CONF}" failed (2: No such file or directory)`
    parse(textOf(m, NGINX_CONF), NGINX_CONF)
    const sites: Site[] = []
    const parts = childrenOf(m.disk, PARTS).filter((name) => name.endsWith('.conf'))
    for (const path of [...parts.map((name) => `${PARTS}/${name}`), ...childrenOf(m.disk, SITES).map((name) => `${SITES}/${name}`)]) {
      if (isError(find(m, path, 'root'))) return `open() "${path}" failed (2: No such file or directory) in ${NGINX_CONF}:60`
      for (const { body = [], name: kind } of parse(textOf(m, path), path)) {
        if (kind !== 'server') continue
        const one = (key: string) => body.find((item) => item.name === key)?.args[0]
        const site: Site = {
          listen: body.filter((item) => item.name === 'listen').map(({ args }) => ({ port: Number(args[0]!.split(':').at(-1)), ssl: args.includes('ssl') })),
          names: body.find((item) => item.name === 'server_name')?.args ?? [],
          root: one('root'),
          cert: one('ssl_certificate'),
          key: one('ssl_certificate_key'),
          redirect: body.find((item) => item.name === 'return')?.args.at(-1),
          locations: body
            .filter((item) => item.name === 'location')
            .map(({ args, body: inner = [] }) => ({ path: args.at(-1) ?? '/', proxy: inner.find((item) => item.name === 'proxy_pass')?.args[0], root: inner.find((item) => item.name === 'root')?.args[0] })),
        }
        if (site.listen.length === 0) site.listen.push({ port: 80, ssl: false })
        for (const file of [site.cert, site.key]) if (file && !exists(m, file)) return `cannot load certificate "${file}": BIO_new_file() failed (SSL: error:80000002:system library::No such file or directory:calling fopen(${file}, r) error:10000080:BIO routines::no such file)`
        const until = site.cert && certUntil(m, site.cert)
        if (until) site.until = until
        sites.push(site)
      }
    }
    return sites
  } catch (error) {
    if (error instanceof NginxError) return error.message
    throw error
  }
}

export const sitesOf = (running: Record<string, string> | undefined): Site[] => JSON.parse(running?.sites ?? '[]') as Site[]

/** Кто занял порт. unit - служба, которая спрашивает: свои процессы ей не мешают. У запущенного руками службы нет. */
export const portOwner = (m: Machine, port: number, unit?: string) => m.procs.find((proc) => (unit === undefined || proc.unit !== unit) && proc.ports.some((item) => item.port === port && item.proto === 'tcp'))

export const nginx: Program = {
  match: (command) => /(^|\/)nginx\b/.test(command),
  start: (m): Started => {
    const sites = readSites(m)
    if (typeof sites === 'string') return { ok: false, status: '1/FAILURE', log: [`nginx: [emerg] ${sites}`, `nginx: configuration file ${NGINX_CONF} test failed`] }
    const ports = [...new Set(sites.flatMap((site) => site.listen.map(({ port }) => port)))]
    const busy = ports.find((port) => portOwner(m, port, 'nginx.service'))
    if (busy) return { ok: false, status: '1/FAILURE', log: [`nginx: [emerg] bind() to 0.0.0.0:${busy} failed (98: Address already in use)`, 'nginx: [emerg] still could not bind()'] }
    return { ok: true, log: [], ports: ports.map((port) => ({ proto: 'tcp', ip: '0.0.0.0', port })), cpu: 0.1, mem: 9, running: { sites: JSON.stringify(sites) } }
  },
}
