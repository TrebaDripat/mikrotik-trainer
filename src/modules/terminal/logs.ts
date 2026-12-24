import { bytes, INDEX_HTML, patchFile, SHOP, shopServer, text, textOf, withFiles, type JournalLine, type Machine } from '@/core/shell'
import { randomFrom } from '@/shared/random'

/** Журналы для заданий: утро магазина с одной историей внутри и обрыв журнала в минуту аварии. */

const ACCESS = '/var/log/nginx/access.log'
const SECOND = 1000
const MINUTE = 60 * SECOND

/** 16/Mar/2027:09:41:07 +0000 - время, как его пишет nginx. */
function nginxTime(at: number): string {
  const [, day = '', month = '', year = '', time = ''] = /(\d\d) (\w{3}) (\d{4}) (\S+)/.exec(new Date(at).toUTCString()) ?? []
  return `${day}/${month}/${year}:${time} +0000`
}
const readTime = (stamp: string) => Date.parse(`${stamp.replaceAll('/', ' ').replace(':', ' ')} UTC`)

/** У здорового сервера журнал покупателей доходит до этой минуты. Магазин лёг раньше - и записи обрываются раньше. */
export function silentFor(m: Machine, minutes: number): Machine {
  return patchFile(m, ACCESS, (body) => body.replace(/\[([^\]]+) \+0000\]/g, (_, stamp: string) => `[${nginxTime(readTime(stamp) - minutes * MINUTE)}]`))
}

// ---------- утро с акцией ----------

export const PROMO = 'MART10'
const today = (clock: string) => Date.parse(`2027-03-16T${clock}Z`)

/** Кто оформлял заказ с промокодом: все получили 500, кое-кто пробовал дважды. */
const FAILED = [
  ['09:41:07', '198.51.100.23'],
  ['09:41:52', '198.51.100.23'],
  ['09:43:18', '203.0.113.31'],
  ['09:44:05', '198.51.100.61'],
  ['09:44:31', '198.51.100.61'],
  ['09:46:50', '203.0.113.12'],
  ['09:48:09', '198.51.100.104'],
  ['09:49:37', '203.0.113.31'],
  ['09:51:15', '198.51.100.9'],
  ['09:51:40', '198.51.100.9'],
  ['09:53:02', '203.0.113.72'],
  ['09:54:46', '198.51.100.35'],
  ['09:56:21', '203.0.113.52'],
  ['09:58:12', '203.0.113.52'],
] as const
export const FAILED_COUNT = FAILED.length

interface Hit {
  at: number
  ip: string
  method: 'GET' | 'POST'
  path: string
  status: number
  agent: string
}

const HOSTS = [9, 12, 17, 23, 31, 35, 48, 52, 61, 66, 72, 85, 93, 104, 118]
const AGENTS = ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_2 like Mac OS X)', 'Mozilla/5.0 (Linux; Android 16; K)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)']
/** Ходят на любой сервер и ищут чужие дыры. */
const PROBES = ['/wp-login.php', '/.env', '/phpmyadmin/', '/.git/config']

function hits(): Hit[] {
  const random = randomFrom(160327)
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!
  const list: Hit[] = []
  const came = (at: number, ip: string, agent: string) => {
    if (random() < 0.2) list.push({ at, ip, method: 'GET', path: '/', status: 301, agent })
    for (const [path, later] of [['/', 0], ['/shop.js', 0], ['/api/products', SECOND]] as const) list.push({ at: at + later, ip, method: 'GET', path, status: 200, agent })
  }
  for (let guest = 0; guest < 66; guest++) {
    const ip = `${pick(['198.51.100', '203.0.113'])}.${pick(HOSTS)}`
    const agent = pick(AGENTS)
    const at = today('08:20:00') + Math.floor(random() * 110 * 60) * SECOND
    came(at, ip, agent)
    if (random() < 0.45) list.push({ at: at + (30 + Math.floor(random() * 90)) * SECOND, ip, method: 'POST', path: '/api/orders', status: 201, agent })
  }
  FAILED.forEach(([clock, ip], index) => {
    const again = FAILED.findIndex(([, other]) => other === ip) < index
    const agent = AGENTS[Number(ip.split('.')[3]) % AGENTS.length]!
    if (!again) came(today(clock) - 70 * SECOND, ip, agent)
    list.push({ at: today(clock), ip, method: 'POST', path: `/api/orders?promo=${PROMO}`, status: 500, agent })
  })
  for (const clock of ['08:31:20', '09:12:44', '09:57:09']) PROBES.forEach((path, index) => list.push({ at: today(clock) + index * SECOND, ip: '203.0.113.200', method: 'GET', path, status: 404, agent: 'Mozilla/5.0 zgrab/0.x' }))
  return list.sort((a, b) => a.at - b.at)
}

/** Код программы, на который показывает след ошибки: номера строк в нём настоящие. */
const ROUTES_PY = `from shop.orders import create_order


def handle(request, db):
    if request.command == "POST":
        cart, promo = request.read_order()
        order = create_order(cart, promo)
        return request.reply(201, order)
    return request.reply(200, db.products())
`
const ORDERS_PY = `from shop.db import promo_percent, save


def create_order(cart, promo):
    total = sum(item["price"] * item["count"] for item in cart)
    if promo:
        percent = promo_percent(promo)
        total = total * (100 - int(percent)) // 100
    return save(cart, total)
`
const TRACE = [
  'Traceback (most recent call last):',
  '  File "/opt/shop/shop/routes.py", line 7, in handle',
  '    order = create_order(cart, promo)',
  '            ^^^^^^^^^^^^^^^^^^^^^^^^^',
  '  File "/opt/shop/shop/orders.py", line 8, in create_order',
  '    total = total * (100 - int(percent)) // 100',
  '                           ^^^^^^^^^^^^',
  "ValueError: invalid literal for int() with base 10: '10%'",
]

/** Сервер к 10:15: в 09:40 началась акция, заказы с промокодом падали, в десять Марина её выключила. */
export function busyMorning(): Machine {
  const m = shopServer()
  const list = hits()
  const sizes: Record<string, number> = { '/': bytes(INDEX_HTML), '/shop.js': bytes(textOf(m, '/var/www/shop/shop.js')), '/api/products': bytes(JSON.stringify(SHOP.products)) }
  const weight = ({ path, status }: Hit) => (status === 301 ? 178 : status === 404 ? 162 : status === 500 ? 33 : status === 201 ? 30 : (sizes[path] ?? 0))
  const access = list.map((hit) => `${hit.ip} - - [${nginxTime(hit.at)}] "${hit.method} ${hit.path} HTTP/1.1" ${hit.status} ${weight(hit)} "-" "${hit.agent}"\n`).join('')

  const who = `python3[${m.units['shop-api.service']?.pid}]`
  const say = (at: number, lines: string[], level: JournalLine['level'] = 'info'): JournalLine[] => lines.map((line) => ({ at, unit: 'shop-api.service', who, text: line, level }))
  let order = SHOP.orders - list.filter((hit) => hit.status === 201).length
  const journal = list
    .filter((hit) => hit.path.startsWith('/api/'))
    .flatMap((hit) => {
      if (hit.status === 500) return say(hit.at, [`ERROR ${hit.method} ${hit.path} 500`, ...TRACE], 'err')
      return say(hit.at, [`INFO ${hit.method} ${hit.path} ${hit.status}${hit.status === 201 ? ` order=${++order}` : ''}`])
    })
  // Раз в две минуты программу спрашивает о здоровье сам сервер: в журнал nginx это не попадает.
  for (let at = today('08:20:30'); at < m.now; at += 2 * MINUTE) journal.push(...say(at, ['INFO GET /api/health 200']))

  const files = withFiles(m, {
    [ACCESS]: text(access, { mode: 0o640, owner: 'www-data', group: 'adm' }),
    '/opt/shop/shop/routes.py': text(ROUTES_PY, { owner: 'shop', days: 12 }),
    '/opt/shop/shop/orders.py': text(ORDERS_PY, { owner: 'shop', days: 12 }),
  })
  return { ...files, journal: [...m.journal, ...journal.sort((a, b) => a.at - b.at)] }
}
