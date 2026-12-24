import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import { clock, isoDay, parts } from '../format'
import { exists, FS_TEXT, isError, writeFile } from '../fs'
import type { Command, Ctx, Machine, Result } from '../types'
import { containerAt, isSelf, knock, request, resolve } from './network'

export const topic = 'Адреса, имена и связь'

/** Настоящих сайтов учебный мир не знает: дело не в сервере, и об этом надо сказать прямо. */
const unknownWorld = (host: string) => (/\.(com|org|net|ru|ua|io|dev|pro|me)$/.test(host) ? 'тренажёр: в настоящий интернет учебный сервер не ходит, он знает только имена магазина, например shop.example\n' : '')

// ---------- ip ----------

interface Card {
  name: string
  mac: string
  up: boolean
  /** 10.0.0.11/24 */
  address: string
}
const macOf = (ip: string) => `52:54:00:${ip.split('.').slice(1).map((part) => Number(part).toString(16).padStart(2, '0')).join(':')}`

/** Сетевые карты: настоящая и мосты, которые завёл Docker. */
function cards(m: Machine): Card[] {
  const bridges = (m.docker?.networks ?? []).filter((net) => net.driver === 'bridge').map((net) => {
    const [base = '', bits = '16'] = net.subnet.split('/')
    const address = `${base.replace(/\.\d+$/, '.1')}/${bits}`
    return { name: net.name === 'bridge' ? 'docker0' : `br-${net.id.slice(0, 12)}`, mac: macOf(address.split('/')[0]!), up: m.docker!.containers.some((item) => item.state === 'running' && item.networks.includes(net.name)), address }
  })
  return [{ name: 'eth0', mac: macOf(m.ip), up: true, address: `${m.ip}/24` }, ...bridges]
}

const broadcastOf = (address: string) => (address.endsWith('/24') ? address.replace(/\.\d+\/24$/, '.255') : address.replace(/\.\d+\.\d+\/16$/, '.255.255'))
const networkOf = (address: string) => (address.endsWith('/24') ? address.replace(/\.\d+\/24$/, '.0/24') : address.replace(/\.\d+\.\d+\/16$/, '.0.0/16'))

const ipManual: Manual = {
  about: 'показывает сетевые адреса и дороги сервера',
  flags: { '-br': 'коротко, по строке на карту', '-4': 'только обычные адреса, IPv4' },
  sub: { a: { about: 'адреса сетевых карт', args: ['какая карта'] }, addr: { about: 'адреса сетевых карт', args: ['show', 'какая карта'] }, r: { about: 'дороги: через кого сервер ходит наружу' }, route: { about: 'дороги: через кого сервер ходит наружу' } },
}
const ip: Command = {
  manual: ipManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, ipManual)
    if (isResult(opts)) return opts
    const [what = '', ...rest] = opts.rest
    const { m } = ctx
    if (/^r(oute)?$/.test(what)) {
      const lines = cards(m).map(({ name, address, up }) => `${networkOf(address)} dev ${name} proto kernel scope link src ${address.split('/')[0]} ${up ? '' : 'linkdown '}\n`)
      return { out: `default via ${m.ip.replace(/\.\d+$/, '.1')} dev eth0 proto static \n${lines.join('')}` }
    }
    if (!/^a(ddr|ddress)?$/.test(what)) return what ? notHere('ip здесь показывает только адреса и дороги: ip a, ip r') : { err: 'Usage: ip [ OPTIONS ] OBJECT { COMMAND | help }\n', code: 255 }
    const wanted = rest.filter((word) => word !== 'show' && word !== 'dev')[0]
    const list = [{ name: 'lo', mac: '', up: true, address: '127.0.0.1/8' }, ...cards(m)].map((card, index) => ({ ...card, index: index + 1 })).filter(({ name }) => !wanted || name === wanted)
    if (list.length === 0) return { err: `Device "${wanted}" does not exist.\n`, code: 1 }
    if (opts.has('-br')) return { out: list.map(({ name, address, up }) => `${name.padEnd(17)}${(name === 'lo' ? 'UNKNOWN' : up ? 'UP' : 'DOWN').padEnd(15)}${address} ${name === 'lo' && !opts.has('-4') ? '::1/128 ' : ''}\n`).join('') }
    const long = list.map(({ index, name, mac, up, address }) => {
      const scope = name === 'lo' ? 'scope host lo' : `brd ${broadcastOf(address)} scope global ${name}`
      const flags = name === 'lo' ? 'LOOPBACK,UP,LOWER_UP' : up ? 'BROADCAST,MULTICAST,UP,LOWER_UP' : 'NO-CARRIER,BROADCAST,MULTICAST,UP'
      const state = name === 'lo' ? 'mtu 65536 qdisc noqueue state UNKNOWN' : name === 'eth0' ? 'mtu 1500 qdisc fq_codel state UP' : `mtu 1500 qdisc noqueue state ${up ? 'UP' : 'DOWN'}`
      const link = opts.has('-4') ? '' : name === 'lo' ? '    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00\n' : `    link/ether ${mac} brd ff:ff:ff:ff:ff:ff\n`
      const six = name === 'lo' && !opts.has('-4') ? '    inet6 ::1/128 scope host noprefixroute \n       valid_lft forever preferred_lft forever\n' : ''
      return `${index}: ${name}: <${flags}> ${state} group default ${name === 'lo' || name === 'eth0' ? 'qlen 1000' : ''}\n${link}    inet ${address} ${scope}\n       valid_lft forever preferred_lft forever\n${six}`
    })
    return { out: long.join('') }
  },
}

// ---------- ping ----------

const pingManual: Manual = { about: 'проверяет, отвечает ли машина и как быстро', flags: { '-c': 'сколько раз спросить; без него ping идёт, пока не остановишь', '-W': 'сколько секунд ждать ответа' }, takes: ['-c', '-W'], args: ['кого: имя или адрес'] }
const ping: Command = {
  manual: pingManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, pingManual)
    if (isResult(opts)) return opts
    const [host] = opts.rest
    if (!host) return { err: 'ping: usage error: Destination address required\n', code: 1 }
    const { m } = ctx
    const target = resolve(m, host)
    if (!target) return { err: `ping: ${host}: Name or service not known\n${unknownWorld(host)}`, code: 2 }
    const inside = m.docker !== null && /^172\.(1[7-9]|20)\./.test(target)
    if (!inside && !/^(127|10\.0\.0|203\.0\.113|198\.51\.100)\./.test(target) && target !== m.ip) return notHere(`до ${target} отсюда не дойти. Учебный сервер знает адреса 10.0.0.x, 203.0.113.x и 198.51.100.x, в настоящий интернет он не ходит`)
    const count = Number(opts.get('-c') ?? 4)
    if (!Number.isInteger(count) || count < 1) return { err: `ping: invalid argument: '${opts.get('-c')}'\n`, code: 1 }
    const near = inside || target.startsWith(m.ip.replace(/\d+$/, ''))
    const here = isSelf(m, target) || inside
    const alive = isSelf(m, target) || containerAt(m, target) !== undefined || (inside && /\.0\.1$/.test(target)) || Object.values(m.dns).includes(target) || target === m.ip.replace(/\d+$/, '1')
    const base = here ? 0.037 : near ? 0.41 : 11.6
    const times = Array.from({ length: count }, (_, index) => base * (1 + ((index * 7) % 5) / 12))
    const shown = host === 'localhost' ? `localhost (${target})` : target
    const seconds = (count - 1) * 1015 + (alive ? 4 : 33)
    let out = `PING ${host} (${target}) 56(84) bytes of data.\n`
    if (alive) out += times.map((time, index) => `64 bytes from ${shown}: icmp_seq=${index + 1} ttl=${near || here ? 64 : 56} time=${time.toFixed(time < 1 ? 3 : 1)} ms\n`).join('')
    else if (near) out += times.map((_, index) => `From ${inside ? target.replace(/\.\d+\.\d+$/, '.0.1') : m.ip} icmp_seq=${index + 1} Destination Host Unreachable\n`).join('')
    if (!opts.has('-c')) out += '^C'
    out += `\n--- ${host} ping statistics ---\n${count} packets transmitted, ${alive ? count : 0} received, ${!alive && near ? `+${count} errors, ` : ''}${alive ? 0 : 100}% packet loss, time ${seconds}ms\n`
    if (alive) {
      const average = times.reduce((sum, time) => sum + time, 0) / count
      const spread = Math.sqrt(times.reduce((sum, time) => sum + (time - average) ** 2, 0) / count)
      out += `rtt min/avg/max/mdev = ${[Math.min(...times), average, Math.max(...times), spread].map((time) => time.toFixed(3)).join('/')} ms\n`
    } else out += '\n'
    if (!opts.has('-c')) out += 'тренажёр: без -c настоящий ping шёл бы, пока не нажмёшь Ctrl+C\n'
    return { out, m: { ...m, now: m.now + seconds }, code: alive ? 0 : 1 }
  },
}

// ---------- имена ----------

const TYPES = ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME', 'SOA', 'ANY']
const ONLY_A = 'тренажёр: у имён здесь есть только адреса, записи A\n'

const dig: Command = {
  pkg: 'bind9-dnsutils',
  manual: { about: 'спрашивает у DNS, какой адрес у имени', sub: { '+short': { about: 'только сам ответ, без подробностей', args: ['какое имя'] } }, args: ['какое имя', 'что спросить: A — адрес, MX — почта; +short — короткий ответ'] },
  run: ({ m, args }) => {
    const words = args.filter((word) => !word.startsWith('+') && !word.startsWith('@') && !TYPES.includes(word.toUpperCase()))
    const flag = words.find((word) => word.startsWith('-'))
    const [name] = words
    if (flag || !name) return notHere(flag ? `dig здесь не знает ключ ${flag}. Обычный вопрос такой: dig shop.example` : 'назови имя: dig shop.example')
    const type = args.find((word) => TYPES.includes(word.toUpperCase()))?.toUpperCase() ?? 'A'
    const address = resolve(m, name)
    const answer = type === 'A' ? address : null
    const err = type === 'A' ? (address ? '' : unknownWorld(name)) : ONLY_A
    if (args.includes('+short')) return { out: answer ? `${answer}\n` : '', err }
    const { weekday, month, day, year } = parts(m.now)
    /** Колонки dig выравнивает табуляциями: по восемь знаков. */
    const tabs = (text: string, stop: number) => text + '\t'.repeat(Math.max(1, stop - Math.floor(text.length / 8)))
    const row = `${tabs(`${name}.`, 3)}300\tIN\tA\t${answer}`
    if (args.includes('+noall')) return { out: args.includes('+answer') && answer ? `${row}\n` : '', err }
    return {
      out: `
; <<>> DiG 9.18.39-0ubuntu0.24.04.2-Ubuntu <<>> ${args.join(' ')}
;; global options: +cmd
;; Got answer:
;; ->>HEADER<<- opcode: QUERY, status: ${address ? 'NOERROR' : 'NXDOMAIN'}, id: ${20_000 + ((name.length * 1931) % 40_000)}
;; flags: qr rd ra; QUERY: 1, ANSWER: ${answer ? 1 : 0}, AUTHORITY: 0, ADDITIONAL: 1

;; OPT PSEUDOSECTION:
; EDNS: version: 0, flags:; udp: 65494
;; QUESTION SECTION:
${tabs(`;${name}.`, 4)}IN\t${type}
${answer ? `\n;; ANSWER SECTION:\n${row}\n` : ''}
;; Query time: 1 msec
;; SERVER: 127.0.0.53#53(127.0.0.53) (UDP)
;; WHEN: ${weekday} ${month} ${String(day).padStart(2, '0')} ${clock(m.now)} UTC ${year}
;; MSG SIZE  rcvd: ${name.length + 29 + (answer ? 16 : 0)}

`,
      err,
    }
  },
}

const host: Command = {
  pkg: 'bind9-dnsutils',
  manual: { about: 'коротко отвечает, какой адрес у имени', args: ['какое имя'] },
  run: ({ m, args: [name] }) => {
    if (!name || name.startsWith('-')) return notHere('назови имя: host shop.example')
    const address = resolve(m, name)
    return address ? { out: `${name} has address ${address}\n` } : { out: `Host ${name} not found: 3(NXDOMAIN)\n`, err: unknownWorld(name), code: 1 }
  },
}

const nslookup: Command = {
  pkg: 'bind9-dnsutils',
  manual: { about: 'спрашивает адрес имени; есть и в Windows', args: ['какое имя'] },
  run: ({ m, args: [name] }) => {
    if (!name || name.startsWith('-')) return notHere('назови имя: nslookup shop.example')
    const address = resolve(m, name)
    const head = 'Server:\t\t127.0.0.53\nAddress:\t127.0.0.53#53\n\n'
    return address ? { out: `${head}Non-authoritative answer:\nName:\t${name}\nAddress: ${address}\n\n` } : { out: `${head}** server can't find ${name}: NXDOMAIN\n\n`, err: unknownWorld(name), code: 1 }
  },
}

// ---------- порт и скачивание ----------

export const SERVICES: Record<number, string> = { 22: 'ssh', 25: 'smtp', 53: 'domain', 80: 'http', 443: 'https', 5432: 'postgresql', 6379: 'redis', 8080: 'http-alt' }

const ncManual: Manual = { about: 'проверяет, открыт ли порт', flags: { '-z': 'только постучать, ничего не отправляя', '-v': 'сказать, что вышло', '-w': 'сколько секунд ждать' }, takes: ['-w'], args: ['куда', 'какой порт'] }
const nc: Command = {
  manual: ncManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, ncManual)
    if (isResult(opts)) return opts
    const [to, port] = opts.rest
    if (!to || !port) return { err: 'usage: nc [-46CDdFhklNnrStUuvZz] [-I length] [-i interval] [-M ttl]\n\t  [-m minttl] [-O length] [-P proxy_username] [-p source_port]\n\t  [-q seconds] [-s sourceaddr] [-T keyword] [-V rtable] [-W recvlimit]\n\t  [-w timeout] [-X proxy_protocol] [-x proxy_address[:port]]\n\t  [destination] [port]\n', code: 1 }
    if (!opts.has('-z')) return notHere('nc здесь только проверяет порт: nc -zv адрес порт')
    const address = resolve(ctx.m, to)
    if (!address) return { err: `nc: getaddrinfo for host "${to}" port ${port}: Name or service not known\n${unknownWorld(to)}`, code: 1 }
    const door = knock(ctx.m, address, Number(port))
    if (door === 'far') return notHere(`${address} — чужая машина, и что на ней слушает, учебный сервер не знает`)
    const named = address === to ? to : `${to} (${address})`
    const say = (text: string) => (opts.has('-v') ? text : '')
    if (door === 'open') return { err: say(`Connection to ${named} ${port} port [tcp/${SERVICES[Number(port)] ?? '*'}] succeeded!\n`) }
    return { err: say(`nc: connect to ${named} port ${port} (tcp) failed: Connection ${door === 'refused' ? 'refused' : 'timed out'}\n`), code: 1 }
  },
}

const wgetManual: Manual = { about: 'скачивает файл по адресу', flags: { '-q': 'молча', '-O': 'под каким именем сохранить; «-» значит сразу на экран', '--no-check-certificate': 'не проверять сертификат' }, takes: ['-O'], args: ['какой адрес'] }
const wget: Command = {
  manual: wgetManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, wgetManual)
    if (isResult(opts)) return opts
    const [address] = opts.rest
    if (!address) return { err: "wget: missing URL\nUsage: wget [OPTION]... [URL]...\n\nTry `wget --help' for more options.\n", code: 1 }
    return download(ctx, address, opts.get('-O'), opts.has('-q'), opts.has('--no-check-certificate'))
  },
}

const REASON: Record<number, string> = { 200: 'OK', 301: 'Moved Permanently', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Time-out' }

function download({ m: start, user }: Ctx, address: string, target: string | undefined, quiet: boolean, insecure: boolean): Result {
  let m = start
  let said = ''
  const stop = (text: string, code: number): Result => ({ m, err: quiet ? '' : `${said}${text}\n`, code })
  let url = /^https?:\/\//.test(address) ? address : `http://${address}`
  for (let jump = 0; jump < 5; jump++) {
    const [, scheme = 'http', name = '', given, path = '/'] = /^(https?):\/\/([^:/]+)(?::(\d+))?(\/.*)?$/.exec(url) ?? []
    if (!name) return stop(`${url}: Invalid host name.`, 1)
    const port = Number(given ?? (scheme === 'https' ? 443 : 80))
    said += `--${isoDay(m.now)} ${clock(m.now)}--  ${scheme}://${name}${given ? `:${given}` : ''}${path}\n`
    const ip = resolve(m, name)
    if (ip !== name) said += `Resolving ${name} (${name})... ${ip ?? 'failed: Name or service not known.'}\n`
    if (!ip) return stop(`wget: unable to resolve host address ‘${name}’`, 4)
    const door = knock(m, ip, port)
    said += `Connecting to ${ip === name ? name : `${name} (${name})|${ip}|`}:${port}... ${door === 'open' ? 'connected.' : `failed: Connection ${door === 'refused' ? 'refused' : 'timed out'}.`}\n`
    if (door !== 'open') return stop(door === 'refused' ? '' : 'тренажёр: настоящий wget попробовал бы ещё, до двадцати раз', 4)
    const answer = request(m, ip, { scheme: scheme as 'http' | 'https', host: name, port, path, method: 'GET', insecure }, 'Wget/1.21.4')
    m = answer.m
    if (answer.failure === 'reset') return stop('HTTP request sent, awaiting response... Read error (Connection reset by peer) in headers.\nтренажёр: настоящий wget попробовал бы ещё, до двадцати раз', 4)
    if (answer.failure === 'expired') return stop(`ERROR: cannot verify ${name}'s certificate, issued by ‘CN=R12,O=Let's Encrypt,C=US’:\n  Issued certificate has expired.\nTo connect to ${name} insecurely, use \`--no-check-certificate'.`, 5)
    if (answer.status === null) return stop('failed: Connection refused.', 4)
    said += `HTTP request sent, awaiting response... ${answer.status} ${REASON[answer.status] ?? ''}\n`
    if (answer.status === 301 && answer.location) {
      said += `Location: ${answer.location} [following]\n`
      url = answer.location
      continue
    }
    const when = `${isoDay(m.now)} ${clock(m.now)}`
    if (answer.status >= 400) return stop(`${when} ERROR ${answer.status}: ${REASON[answer.status] ?? ''}.\n`, 8)
    const size = new TextEncoder().encode(answer.body).length
    let file = target ?? (path.split('?')[0]!.split('/').at(-1) || 'index.html')
    // Готовый файл wget не затирает: новый получает номер в конце.
    for (let copy = 1; !target && exists(m, file.startsWith('/') ? file : `${m.cwd}/${file}`); copy++) file = `${file.replace(/\.\d+$/, '')}.${copy}`
    said += `Length: ${size} [${answer.type}]\nSaving to: ‘${file === '-' ? 'STDOUT' : file}’\n\n${file.slice(0, 19).padEnd(19)} 100%[===================>] ${String(size).padStart(7)}  --.-KB/s    in 0s      \n\n`
    if (file === '-') return { m, out: answer.body, err: quiet ? '' : `${said}${when} (28.4 MB/s) - written to stdout [${size}/${size}]\n\n` }
    const written = writeFile(m, file, answer.body, user)
    if (isError(written)) return stop(`${file}: ${FS_TEXT[written]}\n\nCannot write to ‘${file}’ (Success).`, 3)
    m = written
    return { m, err: quiet ? '' : `${said}${when} (28.4 MB/s) - ‘${file}’ saved [${size}/${size}]\n\n` }
  }
  return stop('20 redirections exceeded.', 8)
}

export const commands: Record<string, Command> = { ip, ping, dig, host, nslookup, nc, wget }
