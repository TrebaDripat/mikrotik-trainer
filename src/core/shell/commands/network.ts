import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import { table } from '../format'
import { FS_TEXT, isError, writeFile } from '../fs'
import { visit } from '../visit'
import type { Command, Machine, Result } from '../types'

export const topic = 'Сеть'

/** Имя превращается в адрес: сначала /etc/hosts и службы DNS, потом как есть. */
export const resolve = (m: Machine, host: string): string | null => (/^\d+(\.\d+){3}$/.test(host) ? host : (m.dns[host] ?? null))
const isSelf = (m: Machine, ip: string) => ip.startsWith('127.') || ip === m.ip || ip === '203.0.113.80'

const REASON: Record<number, string> = { 200: 'OK', 201: 'Created', 301: 'Moved Permanently', 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout' }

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
      if (!isSelf(m, ip)) return fail(28, `Failed to connect to ${host} port ${port} after 135000 ms: Couldn't connect to server`)
      const method = opts.get('-X') ?? (opts.has('-d') ? 'POST' : opts.has('-I') ? 'HEAD' : 'GET')
      const answer = visit(m, { scheme: scheme as 'http' | 'https', host, port, path, method: method === 'HEAD' ? 'GET' : method, from: 'inside', insecure: opts.has('-k') })
      m = answer.m
      if (answer.failure === 'expired') return fail(60, `SSL certificate problem: certificate has expired\nMore details here: https://curl.se/docs/sslcerts.html\n\ncurl failed to verify the legitimacy of the server and therefore could not\nestablish a secure connection to it. To learn more about this situation and\nhow to fix it, please visit the web page mentioned above.`)
      if (answer.status === null) return fail(7, `Failed to connect to ${host} port ${port} after 0 ms: Couldn't connect to server`)
      if (answer.status === 301 && opts.has('-L') && answer.location) {
        url = answer.location
        continue
      }
      const headers = [`HTTP/1.1 ${answer.status} ${REASON[answer.status] ?? ''}`, `Server: ${answer.server || 'SimpleHTTP/0.6 Python/3.12.3'}`, `Date: ${new Date(m.now).toUTCString()}`, `Content-Type: ${answer.type}`, `Content-Length: ${new TextEncoder().encode(answer.body).length}`, ...(answer.location ? [`Location: ${answer.location}`] : [])]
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
      if (tail) out += tail.replaceAll('%{http_code}', String(answer.status)).replaceAll('\\n', '\n')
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
