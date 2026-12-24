import { fromStreet, streetDoor } from '@/core/cluster/street'
import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import { publishedAt } from '../docker/net'
import { askContainer } from '../docker/serve'
import { table } from '../format'
import { FS_TEXT, isError, textOf, writeFile } from '../fs'
import { SHOP } from '../shop'
import { visit, type Ask, type Visit } from '../visit'
import type { Command, Machine, Result } from '../types'

export const topic = 'Сеть'

/** Имя превращается в адрес: сначала файл /etc/hosts, потом служба DNS. */
export function resolve(m: Machine, host: string): string | null {
  if (/^\d+(\.\d+){3}$/.test(host)) return host
  for (const line of textOf(m, '/etc/hosts').split('\n')) {
    const [ip = '', ...names] = line.replace(/#.*/, '').trim().split(/\s+/)
    if (ip.includes('.') && names.includes(host)) return ip
  }
  return m.dns[host] ?? null
}
export const isSelf = (m: Machine, ip: string) => ip.startsWith('127.') || ip === m.ip || ip === SHOP.publicIp

/** Работающий контейнер с этим адресом: с самого сервера до него можно дотянуться и без проброшенных портов. */
export const containerAt = (m: Machine, ip: string) => m.docker?.containers.find((item) => item.state === 'running' && Object.values(item.ips).includes(ip))

/** Постучать в порт с самого сервера. far - чужая машина: что там слушает, учебный сервер не знает. */
export function knock(m: Machine, ip: string, port: number): 'open' | 'refused' | 'timeout' | 'far' {
  // На стенде с кластером магазин живёт в нём, а не на этом компьютере.
  if (m.kube && ip === SHOP.publicIp) return streetDoor(m, port)
  const box = containerAt(m, ip)
  if (box) return box.listen.some((item) => item.port === port && item.proto === 'tcp' && item.ip !== '127.0.0.1') ? 'open' : 'refused'
  if (!isSelf(m, ip)) return 'far'
  const street = ip === SHOP.publicIp
  // Проброшенный порт контейнера экран не закрывает: пакет раньше забирает Docker.
  if (publishedAt(m, port, !street)) return 'open'
  // На внешний адрес запрос приходит с улицы, через сетевой экран.
  if (street && m.firewall.on && !m.firewall.allow.includes(port)) return 'timeout'
  return m.procs.some((proc) => !proc.container && proc.ports.some((item) => item.proto === 'tcp' && item.port === port && ['0.0.0.0', '[::]', '*', ip].includes(item.ip))) ? 'open' : 'refused'
}

/** Спросить с самого сервера: у магазина, у программы на порту или прямо у контейнера. */
export function request(m: Machine, ip: string, ask: Required<Omit<Ask, 'from'>>, agent: string): Omit<Visit, 'location'> & { location?: string } {
  if (m.kube && ip === SHOP.publicIp) return fromStreet(m, ask)
  const box = containerAt(m, ip)
  return box ? askContainer(m, box, ask.port, false, { ...ask, client: ip.replace(/\d+$/, '1'), agent }) : visit(m, { ...ask, from: 'inside' })
}

const REASON: Record<number, string> = { 200: 'OK', 201: 'Created', 301: 'Moved Permanently', 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout' }

/** nginx называет эти два кода по-своему. */
const NGINX_REASON: Record<number, string> = { 503: 'Service Temporarily Unavailable', 504: 'Gateway Time-out' }

const curlManual: Manual = {
  about: 'открывает адрес прямо из терминала, как браузер без картинок',
  flags: { '-I': 'только заголовки ответа', '-i': 'заголовки и сам ответ', '-v': 'рассказать каждый шаг', '-s': 'без таблицы загрузки', '-S': 'но ошибки показывать', '-L': 'идти дальше, если отправили на другой адрес', '-k': 'не проверять сертификат', '-X': 'каким способом: GET, POST', '-o': 'записать ответ в файл', '-w': 'что напечатать в конце: %{http_code} - код ответа', '-H': 'добавить заголовок', '-d': 'отправить эти данные; способ сам станет POST', '-f': 'считать коды 400 и выше ошибкой', '--max-time': 'сколько секунд ждать', '--resolve': 'подсказать адрес для имени' },
  takes: ['-X', '-o', '-w', '-H', '-d', '--max-time', '--resolve'],
  args: ['какой адрес'],
}

const curl: Command = {
  pkg: 'curl',
  manual: curlManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, curlManual)
    if (isResult(opts)) return opts
    const [address] = opts.rest
    if (!address) return { err: "curl: (2) no URL specified\ncurl: try 'curl --help' or 'curl --manual' for more information\n", code: 2 }
    let { m } = ctx
    let url = address
    let err = ''
    for (let jump = 0; jump < 5; jump++) {
      const match = /^(?:(https?):\/\/)?([^:/]+)(?::(\d+))?(\/.*)?$/.exec(url)
      if (!match) return { err: `curl: (3) URL rejected: Malformed input to a URL function\n`, code: 3 }
      const [, scheme = 'http', host = '', given, path = '/'] = match
      const port = Number(given ?? (scheme === 'https' ? 443 : 80))
      const ip = resolve(m, host)
      const quiet = opts.has('-s') && !opts.has('-S')
      const fail = (code: number, text: string): Result => ({ m, out: '', err: quiet ? err : `${err}curl: (${code}) ${text}\n`, code })
      if (!ip) return fail(6, `Could not resolve host: ${host}`)
      if (opts.has('-v')) err += `* Host ${host}:${port} was resolved.\n*   Trying ${ip}:${port}...\n`
      const door = knock(m, ip, port)
      if (opts.has('-v') && door !== 'open') err += `* connect to ${ip} port ${port} from ${m.ip} port 41022 failed: Connection ${door === 'refused' ? 'refused' : 'timed out'}\n`
      if (door === 'far' || door === 'timeout') return fail(28, `Failed to connect to ${host} port ${port} after 135000 ms: Couldn't connect to server`)
      if (door === 'refused') return fail(7, `Failed to connect to ${host} port ${port} after 0 ms: Couldn't connect to server`)
      const method = opts.get('-X') ?? (opts.has('-d') ? 'POST' : opts.has('-I') ? 'HEAD' : 'GET')
      const answer = request(m, ip, { scheme: scheme as 'http' | 'https', host, port, path, method: method === 'HEAD' ? 'GET' : method, insecure: opts.has('-k') }, 'curl/8.5.0')
      m = answer.m
      if (answer.failure === 'expired') return fail(60, `SSL certificate problem: certificate has expired\nMore details here: https://curl.se/docs/sslcerts.html\n\ncurl failed to verify the legitimacy of the server and therefore could not\nestablish a secure connection to it. To learn more about this situation and\nhow to fix it, please visit the web page mentioned above.`)
      if (answer.failure === 'reset') return fail(56, 'Recv failure: Connection reset by peer')
      if (answer.status === null) return fail(7, `Failed to connect to ${host} port ${port} after 0 ms: Couldn't connect to server`)
      if (answer.status === 301 && opts.has('-L') && answer.location) {
        url = answer.location
        continue
      }
      const headers = [`HTTP/1.1 ${answer.status} ${(answer.server.startsWith('nginx') && NGINX_REASON[answer.status]) || (REASON[answer.status] ?? '')}`, `Server: ${answer.server || 'SimpleHTTP/0.6 Python/3.12.3'}`, `Date: ${new Date(m.now).toUTCString()}`, `Content-Type: ${answer.type}`, `Content-Length: ${new TextEncoder().encode(answer.body).length}`, ...(answer.location ? [`Location: ${answer.location}`] : [])]
      if (opts.has('-v')) err += `* Connected to ${host} (${ip}) port ${port}\n> ${method} ${path} HTTP/1.1\n> Host: ${host}${given ? `:${port}` : ''}\n> User-Agent: curl/8.5.0\n> Accept: */*\n>\n${headers.map((line) => `< ${line}\n`).join('')}<\n* Connection #0 to host ${host} left intact\n`
      if (opts.has('-f') && answer.status >= 400) return fail(22, `The requested URL returned error: ${answer.status}`)
      let out = `${opts.has('-I') || opts.has('-i') ? `${headers.join('\n')}\n\n` : ''}${opts.has('-I') ? '' : answer.body.replaceAll('\r\n', '\n')}`
      const file = opts.get('-o')
      if (file) {
        if (file !== '/dev/null') {
          const written = writeFile(m, file, out, ctx.user)
          if (isError(written)) return fail(23, `client returned ERROR on write (${FS_TEXT[written]})`)
          m = written
        }
        out = ''
      }
      const tail = opts.get('-w')
      if (tail) out += tail.replaceAll('%{http_code}', String(answer.status)).replaceAll('%{time_total}', '0.012384').replaceAll('\\n', '\n')
      return { m, out: out && !out.endsWith('\n') ? `${out}\n` : out, err }
    }
    return { m, err: `${err}curl: (47) Maximum (50) redirects followed\n`, code: 47 }
  },
}

const ssManual: Manual = { about: 'кто слушает порты на этом сервере', flags: { '-t': 'TCP', '-u': 'UDP', '-l': 'только те, кто ждёт гостей', '-p': 'какая программа; чужие видны только через sudo', '-n': 'порты цифрами' } }
const ss: Command = {
  manual: ssManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, ssManual)
    if (isResult(opts)) return opts
    if (!opts.has('-l')) return notHere('ss здесь показывает только тех, кто слушает: ss -tulpn')
    const { m, user } = ctx
    const both = opts.has('-t') === opts.has('-u')
    const system = [
      { proto: 'udp' as const, ip: '127.0.0.53%lo', port: 53, who: 'systemd-resolve', pid: 412, owner: 'systemd-resolve' },
      { proto: 'tcp' as const, ip: '127.0.0.53%lo', port: 53, who: 'systemd-resolve', pid: 412, owner: 'systemd-resolve' },
    ]
    const own = m.procs.flatMap((proc) => proc.ports.map((port) => ({ ...port, who: proc.command.split(' ')[0]!.split('/').at(-1)!, pid: proc.pid, owner: proc.user })))
    const rows = [...system, ...own]
      .filter((row) => (row.proto === 'tcp' ? both || opts.has('-t') : both || opts.has('-u')))
      .sort((a, b) => b.proto.localeCompare(a.proto) || a.port - b.port)
      .map((row) => [...(both ? [row.proto] : []), row.proto === 'udp' ? 'UNCONN' : 'LISTEN', '0', row.proto === 'udp' ? '0' : row.who === 'nginx' ? '511' : '4096', `${row.ip}:${row.port}`, row.ip === '[::]' ? '[::]:*' : '0.0.0.0:*', opts.has('-p') && (user === 'root' || row.owner === user) ? `users:(("${row.who}",pid=${row.pid},fd=${row.who === 'nginx' ? 6 : 3}))` : ''])
    return { out: table([[...(both ? ['Netid'] : []), 'State', 'Recv-Q', 'Send-Q', 'Local Address:Port', 'Peer Address:Port', opts.has('-p') ? 'Process' : ''], ...rows], { right: both ? [4, 5] : [3, 4] }) }
  },
}

export const commands: Record<string, Command> = { curl, ss }
