import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import type { Command, Machine, Result } from '../types'

export const topic = 'Сетевой экран'

/** Имена вместо номеров: службы и наборы, которые кладут пакеты nginx и openssh-server. */
const NAMED: Record<string, number[]> = { ssh: [22], openssh: [22], http: [80], https: [443], postgresql: [5432], 'nginx full': [80, 443], 'nginx http': [80], 'nginx https': [443] }
const PORT = ['какой порт: 80/tcp, 443 или имя: OpenSSH']

const manual: Manual = {
  about: 'сетевой экран: кого пускать снаружи',
  flags: { '--force': 'не переспрашивать' },
  sub: {
    status: { about: 'включён ли и какие порты открыты', args: ['verbose — подробно, numbered — с номерами правил'] },
    allow: { about: 'открыть порт', args: PORT },
    deny: { about: 'закрыть порт', args: PORT },
    delete: { about: 'убрать правило', args: ['allow или deny', ...PORT] },
    enable: { about: 'включить экран' },
    disable: { about: 'выключить экран' },
    reload: { about: 'перечитать правила' },
    app: { about: 'готовые имена для программ', args: ['list'] },
  },
}

/** Какие порты назвал человек: 80, 80/tcp, OpenSSH, 'Nginx Full'. */
function portsOf(words: string[]): number[] | null {
  const text = words.join(' ').toLowerCase()
  if (NAMED[text]) return NAMED[text]
  const [, port, proto] = /^(\d+)(?:\/(tcp|udp))?$/.exec(text) ?? []
  return port && proto !== 'udp' && Number(port) > 0 && Number(port) < 65_536 ? [Number(port)] : null
}

const change = (m: Machine, patch: Partial<Machine['firewall']>): Machine => ({ ...m, firewall: { ...m.firewall, ...patch } })
/** Каждый ответ ufw печатает дважды: для обычных адресов и для IPv6. */
const twice = (text: string) => `${text}\n${text} (v6)\n`

function status(m: Machine, look: string | undefined): string {
  const { on, allow, deny = [] } = m.firewall
  if (!on) return 'Status: inactive\n'
  const wide = look === 'verbose' || look === 'numbered'
  const action = (word: string) => (wide ? `${word} IN` : word)
  const rules = [...allow.map((port) => ({ port, word: 'ALLOW' })), ...deny.map((port) => ({ port, word: 'DENY' }))]
  const rows = ['', ' (v6)'].flatMap((six) => rules.map(({ port, word }) => `${`${port}/tcp${six}`.padEnd(26)} ${action(word).padEnd(12)}${`Anywhere${six}`.padEnd(26)}`))
  const pad = look === 'numbered' ? '     ' : ''
  const head = `${pad}${'To'.padEnd(26)} ${'Action'.padEnd(12)}From\n${pad}${'--'.padEnd(26)} ${'------'.padEnd(12)}----\n`
  const more = look === 'verbose' ? 'Logging: on (low)\nDefault: deny (incoming), allow (outgoing), disabled (routed)\nNew profiles: skip\n' : ''
  return `Status: active\n${more}${rows.length > 0 ? `\n${head}${rows.map((row, index) => `${look === 'numbered' ? `[${String(index + 1).padStart(2)}] ` : ''}${row}\n`).join('')}\n` : ''}`
}

/** Поставить или заменить правило для порта. */
function rule(m: Machine, word: 'allow' | 'deny', ports: number[]): Result {
  const { on, allow, deny = [] } = m.firewall
  const [own, other] = word === 'allow' ? [allow, deny] : [deny, allow]
  if (ports.every((port) => own.includes(port))) return { out: twice('Skipping adding existing rule') }
  const added = [...own, ...ports.filter((port) => !own.includes(port))]
  const left = other.filter((port) => !ports.includes(port))
  const said = !on ? 'Rules updated' : left.length < other.length ? 'Rule updated' : 'Rule added'
  return { m: change(m, word === 'allow' ? { allow: added, deny: left } : { allow: left, deny: added }), out: twice(said) }
}

const ufw: Command = {
  manual,
  run: (ctx) => {
    const opts = parseArgs(ctx, manual)
    if (isResult(opts)) return opts
    const { m, user } = ctx
    const [verb = '', ...words] = opts.rest
    if (user !== 'root') return { err: 'ERROR: You need to be root to run this script\n', code: 1 }
    if (verb === 'status') return { out: status(m, words[0]) }
    if (verb === 'allow' || verb === 'deny') {
      const ports = portsOf(words)
      if (words.length === 0) return { err: 'ERROR: Invalid syntax\n', code: 1 }
      return ports ? rule(m, verb, ports) : notHere(`правило «${words.join(' ')}» здесь не понять. Проще всего номером: sudo ufw ${verb} 80/tcp`)
    }
    if (verb === 'delete') {
      const [word = '', ...rest] = words
      const ports = portsOf(rest)
      if (!ports || (word !== 'allow' && word !== 'deny')) return notHere('правило здесь убирают так: sudo ufw delete allow 80/tcp')
      const own = m.firewall[word] ?? []
      if (!ports.some((port) => own.includes(port))) return { out: twice('Could not delete non-existent rule') }
      return { m: change(m, { [word]: own.filter((port) => !ports.includes(port)) }), out: twice(m.firewall.on ? 'Rule deleted' : 'Rules updated') }
    }
    if (verb === 'enable') {
      const warn = m.firewall.allow.includes(22) ? '' : 'тренажёр: порт 22 не открыт. На настоящем сервере зайти заново по SSH уже не выйдет. Сначала sudo ufw allow OpenSSH, потом enable\n'
      const ask = opts.has('--force') ? '' : 'Command may disrupt existing ssh connections. Proceed with operation (y|n)? y\n'
      return { m: change(m, { on: true }), out: `${ask}Firewall is active and enabled on system startup\n${warn}` }
    }
    if (verb === 'disable') return { m: change(m, { on: false }), out: 'Firewall stopped and disabled on system startup\n' }
    if (verb === 'reload') return { out: m.firewall.on ? 'Firewall reloaded\n' : 'Firewall not enabled (skipping reload)\n' }
    if (verb === 'app') return { out: `Available applications:\n${m.packages.nginx ? '  Nginx Full\n  Nginx HTTP\n  Nginx HTTPS\n' : ''}  OpenSSH\n` }
    return verb ? notHere(`ufw ${verb} здесь нет. Есть status, allow, deny, delete, enable и disable`) : { err: 'ERROR: not enough args\n', code: 1 }
  },
}

export const commands: Record<string, Command> = { ufw }
