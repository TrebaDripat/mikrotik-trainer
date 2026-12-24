import { freeSpace, GB, unitPath, usedSpace, visit, type Ask, type Machine, type Proc, type Visit } from '@/core/shell'
import type { Container } from '@/core/shell/docker/types'
import { plural } from '@/shared/plural'

/** Что видно на картинке сервера. Здесь только выводы из его состояния, рисует их ServerPicture. */

export const ASKS = [
  { value: 'home', label: 'Главная', ask: { path: '/' } },
  { value: 'catalog', label: 'Каталог', ask: { path: '/api/products' } },
  { value: 'order', label: 'Оформить заказ', ask: { path: '/api/orders', method: 'POST' } },
] as const satisfies readonly { value: string; label: string; ask: Ask }[]
export type AskId = (typeof ASKS)[number]['value']

export type HostPart = 'nginx' | 'api' | 'db'
/** Где бывает посылка. box - контейнер по имени. */
export type Stop = 'client' | 'door' | HostPart | 'docker' | `box:${string}`
export type TankId = 'disk' | 'memory' | 'cpu'
export type PartId = Stop | TankId

/** ok - работает, bad - сломано, off - выключено или ещё нет, unknown - ученик этого не проверял. */
export type Lamp = 'ok' | 'bad' | 'off' | 'unknown'
export interface Seen {
  lamp: Lamp
  /** Состояние словом. */
  word: string
  /** Порты, версия, сколько заказов. */
  facts: string[]
}
export const UNSEEN = 'не проверено'
const DARK: Seen = { lamp: 'unknown', word: UNSEEN, facts: [] }

export interface Box {
  id: `box:${string}`
  name: string
  image: string
  seen: Seen
  ports: string[]
  stores: string[]
}
export interface Tank {
  id: TankId
  name: string
  /** Насколько полон; null - не проверено. */
  percent: number | null
  text: string
  alarm: boolean
}

// ---------- покупатель ----------

/** Как браузер: сначала https, а если на 443 никого нет, то обычный http. */
export function goShopping(m: Machine, id: AskId): Visit {
  const { ask } = ASKS.find((item) => item.value === id)!
  const safe = visit(m, ask)
  if (safe.failure !== 'refused') return safe
  const plain = visit(m, { ...ask, scheme: 'http' })
  return plain.status === null || plain.status === 301 ? safe : plain
}

const TITLES: Record<number, string> = { 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Temporarily Unavailable', 504: 'Gateway Time-out' }

export interface Got {
  ok: boolean
  text: string
  code: number | null
}

/** Что увидел покупатель. Причин здесь нет: он их и не знает. */
export function gotOf({ status, failure, body }: Visit, ask: AskId): Got {
  if (status === null) return { ok: false, code: null, text: failure === 'timeout' ? 'Тишина, потом ошибка' : failure === 'expired' ? 'Красная страница браузера' : 'Отказ в подключении' }
  if (status >= 400) return { ok: false, code: status, text: `${status} ${TITLES[status] ?? ''}`.trim() }
  if (ask === 'home') {
    const title = /<title>([^<]*)<\/title>/.exec(body)?.[1] ?? ''
    return /магазин/i.test(title) ? { ok: true, code: status, text: 'Страница магазина' } : { ok: false, code: status, text: title ? `Чужая страница: ${title}` : 'Чужая страница' }
  }
  try {
    const data = JSON.parse(body) as unknown
    if (Array.isArray(data)) return { ok: true, code: status, text: `Каталог, ${data.length} ${plural(data.length, 'товар', 'товара', 'товаров')}` }
    if (data && typeof data === 'object' && 'id' in data) return { ok: true, code: status, text: `Заказ № ${String(data.id)} принят` }
  } catch {
    // Ответил не магазин: на этом адресе живёт что-то другое.
  }
  return { ok: false, code: status, text: 'Чужой ответ вместо магазина' }
}

// ---------- программы ----------

const UNIT: Record<HostPart, string> = { nginx: 'nginx.service', api: 'shop-api.service', db: 'postgresql.service' }
const COMMAND: Record<HostPart, RegExp> = { nginx: /(^|\/)nginx\b/, api: /\bapp\.py/, db: /(^|\/)postgres\b/ }

/** Процесс этой части прямо на сервере, без контейнеров. Свой у службы важнее запущенного руками. */
export const procOf = (m: Machine, id: HostPart): Proc | undefined => m.procs.find((proc) => proc.unit === UNIT[id]) ?? m.procs.find((proc) => !proc.container && COMMAND[id].test(proc.command))

function hostPart(m: Machine, id: HostPart): Seen {
  const unit = m.units[UNIT[id]]
  const proc = procOf(m, id)
  const her = id === 'db' ? 'а' : ''
  const ports = [...new Set(proc?.ports.map(({ port }) => port))].sort((a, b) => a - b)
  const facts = ports.length > 0 ? [`${ports.length === 1 ? 'порт' : 'порты'} ${ports.join(', ')}`] : []
  // У службы настройки помнит systemd, у запущенного руками - сам процесс.
  const version = proc?.running?.version ?? (proc?.unit ? m.units[proc.unit]?.running?.version : undefined)
  if (id === 'api' && version) facts.push(`версия ${version}`)
  if (id === 'db' && proc) facts.push(`${m.orders} ${plural(m.orders, 'заказ', 'заказа', 'заказов')}`)
  if (proc && proc.unit !== UNIT[id]) return { lamp: unit?.active === 'failed' ? 'bad' : 'ok', word: `запущен${her} руками`, facts }
  if (unit?.active === 'active') return { lamp: 'ok', word: 'работает', facts }
  if (unit?.active === 'failed') return { lamp: 'bad', word: `упал${her}`, facts }
  if (unit?.active === 'activating') return { lamp: 'bad', word: 'падает по кругу', facts }
  return { lamp: 'off', word: unit || unitPath(m, UNIT[id]) ? `не запущен${her}` : 'службы нет', facts }
}
const onHost = (m: Machine, id: HostPart) => Boolean(m.units[UNIT[id]] ?? unitPath(m, UNIT[id]) ?? procOf(m, id))

function doorOf({ firewall: { on, allow } }: Machine): Seen {
  if (!on) return { lamp: 'off', word: 'экрана нет', facts: ['пускает всех'] }
  const open = allow.includes(443) || allow.includes(80)
  return { lamp: open ? 'ok' : 'bad', word: open ? 'открыта' : 'закрыта', facts: ['пускает на', [...allow].sort((a, b) => a - b).join(', ') || 'ничего'] }
}

// ---------- контейнеры ----------

const ROLE: Record<HostPart, RegExp> = { nginx: /nginx/, api: /\bapp\.py|(^|[/-])api\b/, db: /postgres/ }

function boxSeen({ state, health, exitCode, oom }: Container): Seen {
  const seen = (lamp: Lamp, word: string): Seen => ({ lamp, word, facts: [] })
  if (state === 'restarting') return seen('bad', 'падает по кругу')
  if (state === 'created') return seen('off', 'не запущен')
  if (state === 'exited') return exitCode === 0 ? seen('off', 'закончил') : seen('bad', oom ? 'убит: память' : `упал, код ${exitCode}`)
  return health === 'unhealthy' ? seen('bad', 'нездоров') : health === 'starting' ? seen('off', 'просыпается') : seen('ok', 'работает')
}

const boxOf = (box: Container, hidden: boolean): Box => ({
  id: `box:${box.name}`,
  name: box.name,
  image: box.image.split('/').at(-1)!,
  seen: hidden ? DARK : boxSeen(box),
  ports: hidden ? [] : box.ports.map(({ host, inner }) => `${host}→${inner}`),
  stores: hidden ? [] : box.mounts.map(({ from }) => from),
})

/** Где на картинке стоит тот, до кого дошёл запрос: на самом сервере или в контейнере. */
function seat(m: Machine, node: HostPart): Stop {
  if (!m.docker || procOf(m, node)) return node
  const fits = m.docker.containers.filter((box) => ROLE[node].test(`${box.image} ${box.command}`))
  const box = fits.find(({ state }) => state === 'running') ?? fits[0]
  return box ? `box:${box.name}` : 'docker'
}

// ---------- диск, память, процессор ----------

const memShare = (m: Machine) => Math.min(m.memTotal - 40, m.memBase + m.procs.reduce((sum, proc) => sum + proc.mem, 0)) / m.memTotal
const cpuShare = (m: Machine) => Math.min(1, m.procs.reduce((sum, proc) => sum + proc.cpu, 0) / 100 / m.cpus)

/** Сколько секунд ждёт покупатель. Чем меньше у сервера осталось, тем длиннее очередь: время растёт как 1 / (1 − занятость). */
export const waitOf = (m: Machine) => 0.06 / Math.max(0.006, 1 - Math.max(memShare(m), cpuShare(m)))

const gigabytes = (mb: number) => (mb / 1024).toFixed(1).replace('.', ',')

export function tanksOf(m: Machine, hidden: boolean): Tank[] {
  // Округляем вверх, как df: числа на картинке и в терминале должны сходиться.
  const disk = freeSpace(m) === 0 ? 100 : Math.min(99, Math.ceil((usedSpace(m) / m.diskSize) * 100))
  const memory = Math.round(memShare(m) * 100)
  const cpu = Math.round(cpuShare(m) * 100)
  const tank = (id: TankId, name: string, percent: number, text: string): Tank => (hidden ? { id, name, percent: null, text: '?', alarm: false } : { id, name, percent, text, alarm: percent >= 90 })
  return [
    tank('disk', 'Диск', disk, `${Math.ceil(Math.min(usedSpace(m), m.diskSize) / GB)}/${Math.round(m.diskSize / GB)} ГБ`),
    tank('memory', 'Память', memory, `${gigabytes(memShare(m) * m.memTotal)}/${gigabytes(m.memTotal)} ГБ`),
    tank('cpu', 'ЦП', cpu, `${m.cpus} ${plural(m.cpus, 'ядро', 'ядра', 'ядер')}`),
  ]
}

// ---------- всё вместе ----------

export interface View {
  door: Seen
  parts: { id: HostPart; seen: Seen }[]
  /** null - на сервере нет Docker. */
  boxes: Box[] | null
  tanks: Tank[]
  got: Got
  /** Дорога посылки. Последняя остановка - покупатель, если до ответа дошли, или тот, кто её остановил. */
  stops: Stop[]
  /** Кто и почему остановил. */
  why: string | null
  /** Сколько секунд покупатель ждал. */
  wait: number
}

/** hidden - идёт поломка: виден только ответ покупателю, остальное ученик должен проверить сам. */
export function viewOf(m: Machine, ask: AskId, hidden: boolean): View {
  const answer = goShopping(m, ask)
  const last = answer.hops.at(-1)
  const stuck = last !== undefined && !last.ok
  const road = answer.hops.map((hop): Stop => (hop.node === 'firewall' ? 'door' : seat(m, hop.node)))
  const stops: Stop[] = hidden ? ['client', 'door', 'client'] : ['client', 'door', ...road.filter((stop, index) => stop !== (road[index - 1] ?? 'door')), ...(stuck ? [] : (['client'] as const))]
  const ids = (['nginx', 'api', 'db'] as const).filter((id) => !m.docker || onHost(m, id))
  return {
    door: hidden ? DARK : doorOf(m),
    parts: ids.map((id) => ({ id, seen: hidden ? DARK : hostPart(m, id) })),
    boxes: m.docker && m.docker.containers.map((box) => boxOf(box, hidden)),
    tanks: tanksOf(m, hidden),
    got: gotOf(answer, ask),
    stops,
    // Заметка в visit() написана для самой базы, а здесь она стоит отдельно от неё.
    why: stuck && !hidden ? last.note.replace('до неё', 'до базы').replace('не может записать: место', 'базе некуда писать, место') : null,
    wait: answer.status === null ? 0 : waitOf(m),
  }
}
