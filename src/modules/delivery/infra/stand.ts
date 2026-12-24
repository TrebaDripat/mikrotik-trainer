import { SHOP } from '@/core/shell/shop'
import { FIRST_CODE, OPTIONS, type Code } from './code'
import { changesOf, countOf, type Change, type Line } from './plan'
import { levelOf, newId, type Thing } from './resources'

/** Что коллега подправил в консоли облака. */
export type Drift = 'size' | 'port'

/** Всё, что помнит стенд. Обычные данные: они переживают обновление страницы. */
export interface Bench {
  code: Code
  cloud: Thing[]
  /** Файл состояния: снимок с последнего apply. */
  state: Thing[]
  /** Заказы внутри базы. Нет базы - ноль. */
  orders: number
  /** Счётчик созданного: из него получаются номера. */
  born: number
  drift: Drift | null
  /** Сколько раз коллега уже заходил: размер и порт он меняет по очереди. */
  visits: number
  /** Расхождение хотя бы раз нашли и закрыли. */
  closed: boolean
}

export const start = (): Bench => ({ code: FIRST_CODE, cloud: [], state: [], orders: 0, born: 0, drift: null, visits: 0, closed: false })

const DB = 'aws_db_instance.shop'
const DOOR = 'aws_vpc_security_group_ingress_rule.web'
const plain = (value: string | undefined) => value?.replaceAll('"', '')

/** Что сейчас стоит в облаке на месте поля, которое мог тронуть коллега. */
export function inCloud(cloud: readonly Thing[], drift: Drift): string | undefined {
  return drift === 'size' ? plain(cloud.find((thing) => thing.type === 'aws_instance')?.attrs.instance_type) : cloud.find((thing) => thing.address === DOOR)?.attrs.from_port
}

export const serversIn = (cloud: readonly Thing[]) => cloud.filter((thing) => thing.type === 'aws_instance').length
export const has = (cloud: readonly Thing[], address: string) => cloud.some((thing) => thing.address === address)
/** Цель infra-first: сеть, два сервера и база стоят в облаке. */
export const isBuilt = (cloud: readonly Thing[]) => has(cloud, 'aws_vpc.main') && has(cloud, DB) && serversIn(cloud) >= 2

/** Коллега меняет облако мимо кода: в этот раз размер серверов, в следующий порт. */
export function colleague(bench: Bench): Bench {
  const kinds: Drift[] = (['size', 'port'] as const).filter((kind) => inCloud(bench.cloud, kind) !== undefined)
  const drift = kinds[bench.visits % kinds.length]
  if (!drift || bench.drift) return bench
  const now = inCloud(bench.cloud, drift)!
  const sizes = OPTIONS.size.map((option) => option.value)
  const size = sizes[sizes.indexOf(now) + 1] ?? sizes[0]!
  const port = now === '8080' ? '443' : '8080'
  const cloud = bench.cloud.map((thing) => {
    if (drift === 'size' && thing.type === 'aws_instance') return { ...thing, attrs: { ...thing.attrs, instance_type: `"${size}"` } }
    if (drift === 'port' && thing.address === DOOR) return { ...thing, attrs: { ...thing.attrs, from_port: port, to_port: port } }
    return thing
  })
  return { ...bench, cloud, drift, visits: bench.visits + 1 }
}

/** Записать правку коллеги в код: облако остаётся как есть. */
export function adopt(bench: Bench): Bench {
  const value = bench.drift && inCloud(bench.cloud, bench.drift)
  return value ? { ...bench, code: { ...bench.code, [bench.drift!]: value } } : bench
}

/** Код и облако снова говорят одно и то же: расхождение закрыто. Проверяет это план, поэтому считаем после него. */
export function settle(bench: Bench): Bench {
  if (!bench.drift) return bench
  const now = inCloud(bench.cloud, bench.drift)
  if (now === undefined) return { ...bench, drift: null }
  return now === bench.code[bench.drift] ? { ...bench, drift: null, closed: true } : bench
}

const clock = (seconds: number) => (seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m${seconds % 60}s`)
/** Сколько секунд облако занимается ресурсом. Числа учебные: база в жизни поднимается минуты, остальное секунды. */
const TIME: Record<string, { make: number; change: number; remove: number }> = {
  aws_instance: { make: 13, change: 42, remove: 41 },
  aws_db_instance: { make: 348, change: 60, remove: 252 },
  aws_vpc: { make: 2, change: 1, remove: 1 },
}
const timeOf = (type: string) => TIME[type] ?? { make: 1, change: 1, remove: 1 }

/** Один шаг apply: что напечатано и каким стало облако. */
export interface Step {
  lines: Line[]
  cloud: Thing[]
  /** Адреса, с которыми закончили: их пометки на картинке гаснут. */
  done: string[]
  long: boolean
}

/** Долгое дело Terraform отмечает каждые 10 секунд. Показываем первую отметку, остальные прячет многоточие. */
function waiting(address: string, word: string, seconds: number, id?: string): Line[] {
  if (seconds <= 10) return []
  const line = `${address}: Still ${word}... [${id ? `id=${id}, ` : ''}00m10s elapsed]`
  return seconds < 20 ? [{ text: line }] : [{ text: line }, { text: '…', tone: 'dim' }]
}

/** Работа apply по шагам: сначала удалить лишнее, потом строить от фундамента вверх. */
export function apply(bench: Bench): { steps: Step[]; next: Bench; end: Line[] } {
  const changes = changesOf(bench.code, bench.state, bench.cloud)
  const steps: Step[] = []
  let { cloud, born, orders } = bench

  const work = (group: Change[], word: string, act: (change: Change) => Step['lines'], long: (change: Change) => number) => {
    if (group.length === 0) return
    steps.push({ lines: group.map(({ address, now }) => ({ text: `${address}: ${word}...${word === 'Creating' ? '' : ` [id=${now!.id}]`}` })), cloud, done: [], long: false })
    // Быстрое заканчивается раньше долгого, как в жизни: всё в группе идёт одновременно.
    for (const change of [...group].sort((a, b) => long(a) - long(b))) {
      const lines = act(change)
      steps.push({ lines, cloud, done: [change.address], long: long(change) > 60 })
    }
  }
  const groups = (list: Change[]) => [0, 1, 2, 3].map((level) => list.filter((change) => levelOf(change.type) === level))

  for (const group of groups(changes.filter(({ action }) => action === 'delete' || action === 'replace')).reverse())
    work(
      group,
      'Destroying',
      ({ address, now, type }) => {
        cloud = cloud.filter((thing) => thing.id !== now!.id)
        if (address === DB) orders = 0
        const seconds = timeOf(type).remove
        return [...waiting(address, 'destroying', seconds, now!.id), { text: `${address}: Destruction complete after ${clock(seconds)}` }]
      },
      ({ type }) => timeOf(type).remove,
    )
  for (const group of groups(changes.filter(({ action }) => action !== 'delete'))) {
    work(
      group.filter(({ action }) => action === 'update'),
      'Modifying',
      ({ address, now, type, want }) => {
        cloud = cloud.map((thing) => (thing.id === now!.id ? { ...thing, attrs: want!.attrs } : thing))
        const seconds = timeOf(type).change
        return [...waiting(address, 'modifying', seconds, now!.id), { text: `${address}: Modifications complete after ${clock(seconds)} [id=${now!.id}]` }]
      },
      ({ type }) => timeOf(type).change,
    )
    work(
      group.filter(({ action }) => action !== 'update'),
      'Creating',
      ({ address, type, want, action }) => {
        born += 1
        const id = newId(want!, born)
        cloud = [...cloud, { ...want!, id }]
        // Новую базу наполняют из копии. На месте удалённой её создают пустой, и копировать уже нечего.
        if (address === DB && action === 'create') orders = SHOP.orders
        const seconds = timeOf(type).make
        return [...waiting(address, 'creating', seconds), { text: `${address}: Creation complete after ${clock(seconds)} [id=${id}]` }]
      },
      ({ type }) => timeOf(type).make,
    )
  }
  const { add, change, destroy } = countOf(changes)
  return {
    steps,
    next: settle({ ...bench, cloud, state: cloud, orders, born }),
    end: [{ text: '' }, { text: `Apply complete! Resources: ${add} added, ${change} changed, ${destroy} destroyed.`, tone: 'good' }],
  }
}
