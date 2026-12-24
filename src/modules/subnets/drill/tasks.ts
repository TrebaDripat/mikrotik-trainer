import { formatIp, maskText, sameSubnet, subnetOf } from '@/shared/net/ip'
import { randomFrom } from '@/shared/random'

/** Задачи на подсети. Одно зерно - одна и та же задача, поэтому их можно проверять тестами и повторять. */
export type TaskKind = 'network' | 'neighbours' | 'capacity' | 'last' | 'fit' | 'mask'
export type Level = 'easy' | 'hard'

export interface Task {
  kind: TaskKind
  ask: string
  options: string[]
  right: number
  /** Решение по шагам: так, как считают в уме. */
  solution: string[]
  /** Что нарисовать на линейке адресов: последняя цифра и размер комнаты. Для сетей крупнее /24 линейки нет. */
  ruler: { octet: number; size: number; other?: number } | null
}

type Random = () => number
const between = (random: Random, from: number, to: number) => from + Math.floor(random() * (to - from + 1))
const pick = <T,>(random: Random, items: readonly T[]): T => items[Math.floor(random() * items.length)]!

function mix(random: Random, right: string, wrong: string[]): Pick<Task, 'options' | 'right'> {
  const options = [right, ...[...new Set(wrong)].filter((item) => item !== right).slice(0, 3)]
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[options[i], options[j]] = [options[j]!, options[i]!]
  }
  return { options, right: options.indexOf(right) }
}

/** «1 место», «2 места», «5 мест»: числа в задачах бывают любые. */
export function places(count: number): string {
  const [ten, hundred] = [count % 10, count % 100]
  if (ten === 1 && hundred !== 11) return `${count} место`
  return ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? `${count} места` : `${count} мест`
}

const HOMES = [[192, 168, 88], [192, 168, 1], [10, 0, 5], [172, 16, 40]] as const

interface Room {
  ip: number
  prefix: number
}

function room(random: Random, level: Level): Room {
  const [a, b, c] = pick(random, HOMES)
  const prefix = level === 'easy' ? between(random, 25, 29) : between(random, 19, 29)
  const base = ((a * 256 + b) * 256 + (prefix < 24 ? between(random, 1, 254) : c)) * 256
  const { network, size } = subnetOf(base + between(random, 1, 254), prefix)
  // Служебные адреса устройству не дают: берём из середины комнаты.
  return { ip: network + between(random, 1, size - 2), prefix }
}

const last = (ip: number) => ip % 256
const rulerOf = ({ ip, prefix }: Room): Task['ruler'] => (prefix >= 24 ? { octet: last(ip), size: 2 ** (32 - prefix) } : null)

/** Как найти комнату: размер, потом ближайшее кратное снизу. */
function findRoom({ ip, prefix }: Room): string[] {
  const { size, network, broadcast } = subnetOf(ip, prefix)
  if (prefix >= 24) {
    return [
      `Размер комнаты /${prefix}: 256 разделить на ${2 ** (prefix - 24)}, выходит ${size} адресов.`,
      `Комнаты начинаются с чисел, кратных ${size}. ${last(ip)} попадает в комнату от ${last(network)} до ${last(broadcast)}.`,
    ]
  }
  const third = Math.floor(ip / 256) % 256
  const step = 2 ** (24 - prefix)
  const from = Math.floor(third / step) * step
  return [
    `/${prefix} делит уже третье число: комнаты идут шагом ${step}.`,
    `${third} попадает в отрезок от ${from} до ${from + step - 1}, поэтому сеть начинается с ${formatIp(network)}, а кончается на ${formatIp(broadcast)}.`,
  ]
}

const MAKE: Record<TaskKind, (random: Random, level: Level) => Task> = {
  network: (random, level) => {
    const it = room(random, level)
    const { network, size, broadcast, first } = subnetOf(it.ip, it.prefix)
    const right = `${formatIp(network)}/${it.prefix}`
    const near = [network - size, network + size, broadcast, first, network - (last(network) || size)].filter((ip) => ip >= 0)
    return {
      kind: 'network',
      ask: `В какой сети живёт ${formatIp(it.ip)}/${it.prefix}?`,
      ...mix(random, right, near.map((ip) => `${formatIp(ip)}/${it.prefix}`)),
      solution: [...findRoom(it), `Адрес сети — первый в комнате: ${right}.`],
      ruler: rulerOf(it),
    }
  },
  neighbours: (random, level) => {
    const it = room(random, level)
    const { network, size, first, last: end } = subnetOf(it.ip, it.prefix)
    const together = random() < 0.5
    const inside = between(random, first, end)
    let other = together ? (inside === it.ip ? (it.ip === end ? first : it.ip + 1) : inside) : network + size + between(random, 1, Math.max(1, size - 2))
    // За последней комнатой четвёртого числа уже другая сеть: берём соседнюю снизу.
    if (!together && it.prefix >= 24 && Math.floor(other / 256) !== Math.floor(it.ip / 256)) other = network - size + between(random, 1, Math.max(1, size - 2))
    const same = sameSubnet(it.ip, other, it.prefix)
    const options = ['Напрямую: они в одной сети', 'Только через роутер: сети разные']
    // У /24 решает третье число: линейка четвёртого тут только запутает.
    const whole = it.prefix === 24
    const ruler = whole ? null : rulerOf(it)
    return {
      kind: 'neighbours',
      ask: `${formatIp(it.ip)} и ${formatIp(other)}, у обоих маска /${it.prefix}. Как они поговорят?`,
      options,
      right: same ? 0 : 1,
      solution: [...(whole ? ['Маска /24: сеть — это первые три числа. Сравни их.'] : findRoom(it)), `${it.prefix > 24 ? last(other) : formatIp(other)} ${same ? 'в этой же комнате, роутер не нужен' : 'уже в другой, поэтому посылка пойдёт через шлюз'}.`],
      ruler: ruler && { ...ruler, other: last(other) },
    }
  },
  capacity: (random, level) => {
    const prefix = level === 'easy' ? between(random, 24, 30) : between(random, 20, 30)
    const { size, usable } = subnetOf(0, prefix)
    return {
      kind: 'capacity',
      ask: `Сколько устройств поместится в сеть /${prefix}?`,
      ...mix(random, String(usable), [String(size), String(size / 2 - 2), String(usable * 2 + 2), String(size - 1)]),
      solution: [`На номер устройства осталось 32 − ${prefix} = ${32 - prefix} бит, это ${size} адресов.`, `Первый — имя самой сети, последний — «всем сразу». Остаётся ${places(usable)}.`],
      ruler: prefix >= 24 ? { octet: 0, size } : null,
    }
  },
  last: (random, level) => {
    const it = room(random, level)
    const net = subnetOf(it.ip, it.prefix)
    return {
      kind: 'last',
      ask: `Какой самый большой адрес можно выдать устройству в сети ${formatIp(net.network)}/${it.prefix}?`,
      ...mix(random, formatIp(net.last), [net.broadcast, net.last - 1, net.broadcast + 1, net.first].map(formatIp)),
      solution: [...findRoom({ ip: net.network, prefix: it.prefix }), `${formatIp(net.broadcast)} занят под «всем сразу», поэтому последний для устройства — ${formatIp(net.last)}.`],
      ruler: rulerOf({ ip: net.last, prefix: it.prefix }),
    }
  },
  fit: (random, level) => {
    const what = pick(random, ['камер', 'телефонов', 'касс', 'ноутбуков'])
    const count = level === 'easy' ? between(random, 5, 120) : between(random, 5, 900)
    const prefix = [30, 29, 28, 27, 26, 25, 24, 23, 22].find((item) => 2 ** (32 - item) - 2 >= count + 1)!
    const usable = 2 ** (32 - prefix) - 2
    return {
      kind: 'fit',
      ask: `Нужна отдельная сеть на ${count} ${what} и роутер. Какая маска подойдёт с самым маленьким запасом?`,
      ...mix(random, `/${prefix}`, [`/${prefix + 1}`, `/${prefix - 1}`, `/${prefix + 2}`]),
      solution: [`Нужно ${places(count + 1)}: роутер тоже занимает адрес.`, `В /${prefix + 1} их ${places(2 ** (31 - prefix) - 2).split(' ')[0]}, не хватит. В /${prefix} уже ${usable}.`, 'На работе берут с запасом: через год устройств станет больше.'],
      ruler: null,
    }
  },
  mask: (random, level) => {
    const prefix = level === 'easy' ? between(random, 24, 30) : between(random, 17, 30)
    const right = maskText(prefix)
    return {
      kind: 'mask',
      ask: `Windows просит маску цифрами. Что вписать вместо /${prefix}?`,
      ...mix(random, right, [maskText(prefix - 1), maskText(prefix + 1), maskText(prefix >= 24 ? prefix - 8 : prefix + 8)]),
      solution:
        prefix >= 24
          ? [`Первые три числа — 255: это 24 бита. Осталось ${prefix - 24}.`, `Последнее число: 256 минус размер комнаты ${2 ** (32 - prefix)}, то есть ${256 - 2 ** (32 - prefix)}. Маска ${right}.`]
          : [`Первые два числа — 255: это 16 бит. На третье осталось ${prefix - 16}.`, `Третье число: 256 минус шаг комнат ${2 ** (24 - prefix)}, то есть ${256 - 2 ** (24 - prefix)}. Маска ${right}.`],
      ruler: null,
    }
  },
}

export const TASK_KINDS = Object.keys(MAKE) as TaskKind[]

/** Задача номер n: виды идут по кругу, чтобы одинаковые не попадались подряд. */
export function makeTask(seed: number, n: number, level: Level): Task {
  const random = randomFrom(seed * 7919 + n * 104729)
  random()
  return MAKE[TASK_KINDS[(n + seed) % TASK_KINDS.length]!](random, level)
}
