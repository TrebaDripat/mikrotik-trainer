/** Узлы слева направо: компьютер, роутер первого офиса, роутер второго, компьютер. */
export const NODES = [
  { name: 'Ноутбук', address: '192.168.88.254', place: 'Первый офис' },
  { name: 'Роутер 1', address: '192.168.88.1', line: '10.0.0.1', place: 'Первый офис' },
  { name: 'Роутер 2', address: '192.168.99.1', line: '10.0.0.2', place: 'Второй офис' },
  { name: 'Компьютер', address: '192.168.99.20', place: 'Второй офис' },
] as const

export type NodeIndex = 0 | 1 | 2 | 3
/** Из какого офиса отправляют ping. */
export type From = 'first' | 'second'

/** Какие маршруты вписаны: у первого роутера про второй офис, у второго про первый. */
export interface Routes {
  first: boolean
  second: boolean
}

export interface Leg {
  from: NodeIndex
  /** Докуда пакет дошёл. */
  to: NodeIndex
  lost: boolean
}

export interface Ping {
  there: Leg
  /** null - запрос не дошёл, отвечать было не на что. */
  back: Leg | null
}

/** Путь в одну сторону. Чужую сеть должен знать роутер отправителя: у роутера получателя она уже рядом. */
function leg(from: 0 | 3, routes: Routes): Leg {
  const known = from === 0 ? routes.first : routes.second
  if (known) return { from, to: from === 0 ? 3 : 0, lost: false }
  return { from, to: from === 0 ? 1 : 2, lost: true }
}

export function ping(from: From, routes: Routes): Ping {
  const start = from === 'first' ? 0 : 3
  const there = leg(start, routes)
  return { there, back: there.lost ? null : leg(start === 0 ? 3 : 0, routes) }
}

const missing = (node: NodeIndex) => (node === 1 ? '192.168.99.0/24' : '192.168.88.0/24')

export function explain({ there, back }: Ping): string {
  if (there.lost) return `Запрос пропал на узле «${NODES[there.to].name}». Строки про ${missing(there.to)} у него нет, поэтому он отправил пакет провайдеру, а тот серые адреса выбрасывает.`
  if (back?.lost) return `Запрос дошёл, а ответ пропал на узле «${NODES[back.to].name}»: он не знает дороги в ${missing(back.to)}. На экране та же тишина, хотя полпути работает.`
  return 'Запрос дошёл, ответ вернулся: каждый роутер знает сеть другого. Убери любую галочку, и ping снова замолчит.'
}
