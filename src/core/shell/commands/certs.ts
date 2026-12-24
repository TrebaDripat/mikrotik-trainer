import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs, type Opts } from '../args'
import { clock, isoDay, parts } from '../format'
import { childrenOf, FS_TEXT, isError, readFile, textOf, writeFile } from '../fs'
import { certText } from '../machine'
import { sitesOf } from '../programs/nginx'
import { callProgram, runApart } from '../run'
import { visit } from '../visit'
import type { Command, Ctx, Machine, Result } from '../types'
import { knock, resolve } from './network'

export const topic = 'Сертификаты'

const DAY = 86_400_000
/** С 10 февраля 2027 года Let's Encrypt выдаёт обычные сертификаты на 64 дня, раньше было 90. */
const NEW_LIFE = 64 * DAY
const OLD_LIFE = 90 * DAY
const SHORTER_SINCE = Date.UTC(2027, 1, 10)

interface Cert {
  subject: string
  issuer: string
  from: number
  until: number
}
const ISSUER = "C = US, O = Let's Encrypt, CN = R12"

/** Прочитать сертификат из файла или из ответа s_client: даты в них записаны по-разному. */
export function readCert(text: string): Cert | null {
  const date = (which: string) => Date.parse(new RegExp(`not ?${which} ?[=:] ?(.+? GMT)`, 'i').exec(text)?.[1] ?? '')
  const [from, until] = [date('before'), date('after')]
  if (Number.isNaN(from) || Number.isNaN(until)) return null
  return { subject: /subject=(.+)/.exec(text)?.[1] ?? '', issuer: /issuer=(.+)/.exec(text)?.[1] ?? ISSUER, from, until }
}

/** Mar  6 08:12:43 2027 GMT */
const certDate = (at: number) => `${parts(at).month} ${String(parts(at).day).padStart(2)} ${clock(at)} ${parts(at).year} GMT`

// ---------- openssl ----------

const SHOW: Record<string, (cert: Cert) => string> = {
  '-dates': ({ from, until }) => `notBefore=${certDate(from)}\nnotAfter=${certDate(until)}\n`,
  '-startdate': ({ from }) => `notBefore=${certDate(from)}\n`,
  '-enddate': ({ until }) => `notAfter=${certDate(until)}\n`,
  '-subject': ({ subject }) => `subject=${subject}\n`,
  '-issuer': ({ issuer }) => `issuer=${issuer}\n`,
}

const opensslManual: Manual = {
  about: 'работает с сертификатами и ключами',
  sub: {
    x509: {
      about: 'прочитать сертификат',
      flags: { '-in': 'из какого файла; без него — из трубы', '-noout': 'не печатать сам сертификат', '-dates': 'с какого и до какого дня годен', '-startdate': 'с какого дня', '-enddate': 'до какого дня', '-subject': 'на какое имя выдан', '-issuer': 'кто выдал', '-checkend': 'кончится ли он через столько секунд' },
      takes: ['-in', '-checkend'],
    },
    s_client: { about: 'подключиться к серверу и посмотреть, какой сертификат он отдаёт', flags: { '-connect': 'куда: имя:443', '-servername': 'какой сайт нужен, если их на сервере несколько' }, takes: ['-connect', '-servername'] },
    version: { about: 'какая версия' },
  },
}

function x509(ctx: Ctx, opts: Opts, words: string[]): Result {
  const path = opts.get('-in')
  const file = path === undefined ? null : readFile(ctx.m, path, ctx.user)
  if (isError(file)) return { err: `Could not open file or uri for loading certificate from ${path}\n40C7D4F2AD7F0000:error:${file === 'EACCES' ? '8000000D' : '80000002'}:system library:file_open:${FS_TEXT[file]}:../providers/implementations/storemgmt/file_store.c:267:calling stat(${path})\nUnable to load certificate\n`, code: 1 }
  if (!file && ctx.stdin === null) return notHere('дай сертификат: файлом через -in или трубой после openssl s_client')
  const text = file?.text ?? ctx.stdin ?? ''
  const cert = readCert(text)
  if (!cert) return { err: `Could not read certificate from ${path ?? '<stdin>'}\nUnable to load certificate\n`, code: 1 }
  const seconds = opts.get('-checkend')
  if (seconds !== undefined) return cert.until - ctx.m.now > Number(seconds) * 1000 ? { out: 'Certificate will not expire\n' } : { out: 'Certificate will expire\n', code: 1 }
  const body = opts.has('-noout') ? '' : `${/-----BEGIN[\s\S]+?-----END CERTIFICATE-----/.exec(text)?.[0] ?? ''}\n`
  return { out: words.map((word) => SHOW[word]?.(cert) ?? '').join('') + body }
}

/** Сертификат, который nginx отдаёт прямо сейчас: он в памяти и от файла на диске может отличаться. */
function served(m: Machine, host: string, port: number): Cert | null {
  const sites = sitesOf(m.units['nginx.service']?.running).filter((site) => site.listen.some((item) => item.port === port && item.ssl))
  const site = sites.find((item) => item.names.includes(host)) ?? sites[0]
  if (!site?.until) return null
  const file = readCert(textOf(m, site.cert ?? ''))
  const from = file?.until === site.until ? file.from : site.until - (site.until - OLD_LIFE < SHORTER_SINCE ? OLD_LIFE : NEW_LIFE)
  return { subject: `CN = ${site.names[0] ?? host}`, issuer: ISSUER, from, until: site.until }
}

function client({ m, stdin, tty }: Ctx, opts: Opts): Result {
  const [host = '', port = '443'] = (opts.get('-connect') ?? '').split(':')
  if (!host) return notHere('скажи, куда подключаться: openssl s_client -connect shop.example:443')
  const ip = resolve(m, host)
  if (!ip) return { err: `40C7D4F2AD7F0000:error:10080002:BIO routines:BIO_lookup_ex:system lib:../crypto/bio/bio_addr.c:738:Name or service not known\nconnect:errno=22\n`, code: 1 }
  const door = knock(m, ip, Number(port))
  if (door === 'far') return notHere(`${host} — чужая машина, её сертификата учебный сервер не знает`)
  if (door !== 'open') return { err: `connect:errno=${door === 'refused' ? 111 : 110}\n`, code: 1 }
  const cert = served(m, opts.get('-servername') ?? host, Number(port))
  if (!cert) return { out: 'CONNECTED(00000003)\n---\nno peer certificate available\n---\n', err: '40C7D4F2AD7F0000:error:0A00010B:SSL routines:ssl3_get_record:wrong version number:../ssl/record/ssl3_record.c:354:\n', code: 1 }
  const late = cert.until < m.now
  const verify = late ? `verify error:num=10:certificate has expired\nnotAfter=${certDate(cert.until)}\nverify return:1\n` : 'verify return:1\n'
  return {
    err: `depth=0 ${cert.subject}\n${verify}${stdin === null ? '' : 'DONE\n'}`,
    out: `CONNECTED(00000003)
---
Certificate chain
 0 s:${cert.subject}
   i:${cert.issuer}
   v:NotBefore: ${certDate(cert.from)}; NotAfter: ${certDate(cert.until)}
---
Server certificate
-----BEGIN CERTIFICATE-----
учебный сертификат, настоящих ключей здесь нет
-----END CERTIFICATE-----
subject=${cert.subject}
issuer=${cert.issuer}
---
New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
Verify return code: ${late ? '10 (certificate has expired)' : '0 (ok)'}
---
${tty && stdin === null ? 'тренажёр: настоящий s_client ждал бы дальше, выходят из него через Ctrl+C. С «echo |» впереди он закроется сам\n' : ''}`,
  }
}

const openssl: Command = {
  pkg: 'openssl',
  manual: opensslManual,
  run: (ctx) => {
    const [verb = '', ...words] = ctx.args
    if (verb === 'version') return { out: 'OpenSSL 3.0.13 30 Jan 2024 (Library: OpenSSL 3.0.13 30 Jan 2024)\n' }
    const manual = opensslManual.sub?.[verb]
    if (!manual) return notHere('openssl здесь умеет прочитать сертификат, x509, и спросить его у сервера, s_client')
    const opts = parseArgs({ name: `openssl ${verb}`, args: words }, manual)
    if (isResult(opts)) return opts
    return verb === 'x509' ? x509(ctx, opts, words) : client(ctx, opts)
  },
}

// ---------- certbot ----------

const LIVE = '/etc/letsencrypt/live'
const HOOKS = '/etc/letsencrypt/renewal-hooks/deploy'
const LINE = `${'- '.repeat(39)}-`
const FOUND = (m: Machine) => childrenOf(m.disk, LIVE).flatMap((name) => {
  const path = `${LIVE}/${name}/fullchain.pem`
  const cert = readCert(textOf(m, path))
  return cert ? [{ name, path, ...cert }] : []
})

function certificates(m: Machine): string {
  const list = FOUND(m).map(({ name, path, until }) => {
    const days = Math.floor((until - m.now) / DAY)
    const state = until < m.now ? 'INVALID: EXPIRED' : days < 1 ? `VALID: ${Math.floor((until - m.now) / 3_600_000)} hour(s)` : `VALID: ${days} day${days === 1 ? '' : 's'}`
    return `  Certificate Name: ${name}\n    Key Type: ECDSA\n    Domains: ${name}\n    Expiry Date: ${isoDay(until)} ${clock(until)}+00:00 (${state})\n    Certificate Path: ${path}\n    Private Key Path: ${path.replace('fullchain', 'privkey')}\n`
  })
  return `\n${LINE}\n${list.length > 0 ? `Found the following certs:\n${list.join('')}` : 'No certificates found.\n'}${LINE}\n`
}

/** Let's Encrypt заходит на сайт снаружи, через порт 80: закрыт он - не будет и сертификата. */
function challenge(m: Machine, name: string): string | null {
  const { failure } = visit(m, { scheme: 'http', host: name, path: '/.well-known/acme-challenge/proba' })
  if (!failure) return null
  const reason = failure === 'timeout' ? 'Timeout during connect (likely firewall problem)' : 'Connection refused'
  return `Certbot failed to authenticate some domains (authenticator: webroot). The Certificate Authority reported these problems:\n  Domain: ${name}\n  Type:   connection\n  Detail: ${m.dns[name] ?? name}: Fetching http://${name}/.well-known/acme-challenge/proba: ${reason}\n\nFailed to renew certificate ${name} with error: Some challenges have failed.\n`
}

/** Продлить всё, чему пора. Меняются только файлы: nginx держит старый сертификат в памяти, пока его не попросят перечитать. */
function renew(ctx: Ctx, opts: Opts): Result {
  const dry = opts.has('--dry-run')
  let { m } = ctx
  let out = ''
  const good: string[] = []
  const bad: string[] = []
  const early: string[] = []
  for (const { name, path, from, until } of FOUND(m)) {
    out += `\n${LINE}\nProcessing /etc/letsencrypt/renewal/${name}.conf\n${LINE}\n`
    if (!dry && !opts.has('--force-renewal') && until - m.now >= (until - from) / 3) {
      out += 'Certificate not yet due for renewal\n'
      early.push(`  ${path} expires on ${isoDay(until)} (skipped)\n`)
      continue
    }
    out += `${dry ? 'Simulating renewal of' : 'Renewing'} an existing certificate for ${name}\n`
    const trouble = challenge(m, name)
    if (trouble) {
      out += `\n${trouble}`
      bad.push(`  ${path} (failure)\n`)
      continue
    }
    good.push(`  ${path} (success)\n`)
    if (dry) continue
    // Начало срока ставят на час раньше: у покупателя часы могут немного отставать.
    const start = m.now - 3_600_000
    for (const [file, text] of [[path, certText(start, start + NEW_LIFE)], [path.replace('fullchain', 'privkey'), 'учебный ключ, настоящего здесь нет\n']] as const) {
      const written = writeFile(m, file, text, 'root')
      if (!isError(written)) m = written
    }
    for (const hook of childrenOf(m.disk, HOOKS)) {
      const ran = callProgram({ ...ctx, m, user: 'root' }, [`${HOOKS}/${hook}`], { stdin: null, tty: false })
      m = ran.m ?? m
      if (ran.out || ran.err) out += `Hook 'deploy-hook' ran with output:\n ${(ran.err ?? '') + (ran.out ?? '')}`
    }
    const command = opts.get('--deploy-hook')
    if (command) m = runApart(m, command, { user: 'root', env: { PATH: ctx.env.PATH ?? '' } }).m
  }
  const kind = dry ? 'simulated renewals' : 'renewals'
  out += `\n${LINE}\n${good.length > 0 ? `Congratulations, all ${kind} succeeded: \n${good.join('')}` : bad.length > 0 ? `All ${kind} failed. The following certificates could not be renewed:\n${bad.join('')}` : `${early.length > 0 ? `The following certificates are not due for renewal yet:\n${early.join('')}` : ''}No renewals were attempted.\n`}${LINE}\n`
  if (bad.length > 0) out += `${bad.length} renew failure(s), 0 parse failure(s)\nAsk for help or search for solutions at https://community.letsencrypt.org. See the logfile /var/log/letsencrypt/letsencrypt.log or re-run Certbot with -v for more details.\n`
  return { m, out, code: bad.length > 0 ? 1 : 0 }
}

const RENEW_FLAGS = { '--dry-run': 'проба: проверить всё, ничего не меняя', '--force-renewal': 'продлить, даже если рано', '--deploy-hook': 'что выполнить после удачного продления', '-q': 'молчать, если всё хорошо' }
const certbotManual: Manual = {
  about: "получает и продлевает бесплатные сертификаты Let's Encrypt",
  flags: RENEW_FLAGS,
  takes: ['--deploy-hook'],
  sub: { certificates: { about: 'какие сертификаты есть и до какого дня' }, renew: { about: 'продлить те, у которых осталось меньше трети срока' } },
}
const certbot: Command = {
  pkg: 'certbot',
  manual: certbotManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, certbotManual)
    if (isResult(opts)) return opts
    if (ctx.user !== 'root') return { err: "The following error was encountered:\n[Errno 13] Permission denied: '/var/log/letsencrypt/.certbot.lock'\nEither run as root, or set --config-dir, --work-dir, and --logs-dir to writeable paths.\n", code: 1 }
    const [verb] = opts.rest
    if (verb !== 'certificates' && verb !== 'renew') return notHere('certbot здесь умеет показать сертификаты и продлить их: certificates, renew, renew --dry-run')
    const log = 'Saving debug log to /var/log/letsencrypt/letsencrypt.log\n'
    const noted = writeFile(ctx.m, '/var/log/letsencrypt/letsencrypt.log', `${isoDay(ctx.m.now)} ${clock(ctx.m.now)},118:DEBUG:certbot._internal.main:Arguments: ${JSON.stringify(ctx.args)}\n`, 'root', true)
    const m = isError(noted) ? ctx.m : noted
    if (verb === 'certificates') return { m, err: log, out: certificates(m) }
    const result = renew({ ...ctx, m }, opts)
    // Молчит -q только об успехе: о провале он расскажет.
    return opts.has('-q') ? { m: result.m, code: result.code, err: result.code ? result.out : '' } : { ...result, err: log }
  },
}

export const commands: Record<string, Command> = { openssl, certbot }
