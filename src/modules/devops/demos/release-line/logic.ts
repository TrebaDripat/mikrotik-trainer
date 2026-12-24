import { plural } from '@/shared/plural'

/** Дорога правки от ноутбука до покупателя. Каждый шаг делает человек или робот. Минуты взяты для примера. */
export type StepId = 'check' | 'review' | 'build' | 'stage' | 'deploy'

interface Way {
  /** Сколько правка лежит до начала шага и сколько над ней работают, минуты. */
  wait: number
  work: number
  text: string
}
export interface Step {
  id: StepId
  name: string
  hand: Way
  /** null - этот шаг роботу не отдать. */
  robot: Way | null
  /** Сколько отдельных действий делает человек: каждое можно забыть или сделать не так. */
  acts: number
  /** Самый частый промах. */
  slip: string
}

const HOUR = 60
export const STEPS: readonly Step[] = [
  { id: 'check', name: 'Проверка', hand: { wait: 90, work: 30, text: 'ждёт, пока у Ильи дойдут руки' }, robot: { wait: 0, work: 4, text: 'робот начинает, как только правка попала в Git' }, acts: 4, slip: 'одну проверку забыли' },
  { id: 'review', name: 'Чтение', hand: { wait: 2 * HOUR, work: 15, text: 'ждёт, пока освободится коллега' }, robot: null, acts: 1, slip: 'длинную правку пролистали' },
  { id: 'build', name: 'Сборка', hand: { wait: 30, work: 20, text: 'Илья собирает версию на своём ноутбуке' }, robot: { wait: 0, work: 3, text: 'робот собирает на чистой машине' }, acts: 5, slip: 'в сборку попал черновик' },
  { id: 'stage', name: 'Репетиция', hand: { wait: 15 * HOUR, work: 40, text: 'ждёт до утра: пробный сервер занят' }, robot: { wait: 0, work: 5, text: 'робот ставит на пробный сервер сам, хоть ночью' }, acts: 6, slip: 'поправили руками и не записали' },
  { id: 'deploy', name: 'Выкатка', hand: { wait: 24 * HOUR, work: 45, text: 'ждёт вторника и человека с доступом' }, robot: { wait: 0, work: 3, text: 'кнопку жмёт человек, остальное делает робот' }, acts: 9, slip: 'службу забыли перезапустить' },
]
/** Шаги, которые можно отдать роботу. */
export const FOR_ROBOT: readonly StepId[] = STEPS.filter((step) => step.robot).map((step) => step.id)

export interface Row extends Step {
  byRobot: boolean
  way: Way
  /** Когда шаг начался, минуты от коммита. */
  start: number
}
export interface Trip {
  rows: Row[]
  total: number
  work: number
  acts: number
  /** Шаг, где у человека больше всего действий: там и ошибаются чаще. null - руками осталось только чтение. */
  risky: StepId | null
}

export function trip(robots: readonly StepId[]): Trip {
  let clock = 0
  const rows = STEPS.map((step): Row => {
    const byRobot = step.robot !== null && robots.includes(step.id)
    const way = byRobot ? step.robot! : step.hand
    const row = { ...step, byRobot, way, start: clock }
    clock += way.wait + way.work
    return row
  })
  const byHand = rows.filter((row) => !row.byRobot)
  const worst = byHand.filter((row) => row.robot).sort((a, b) => b.acts - a.acts)[0]
  return { rows, total: clock, work: rows.reduce((sum, { way }) => sum + way.work, 0), acts: byHand.reduce((sum, { acts }) => sum + acts, 0), risky: worst?.id ?? null }
}
/** Во что обходится дорога, где всё руками: по ней нарисована шкала. */
export const LONGEST = trip([]).total

/** 2730 - «1 день 21 час», 150 - «2 часа 30 минут». Минуты у суток не важны. */
export function span(minutes: number): string {
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60]
  const parts = [days && `${days} ${plural(days, 'день', 'дня', 'дней')}`, hours && `${hours} ${plural(hours, 'час', 'часа', 'часов')}`, !days && rest && `${rest} ${plural(rest, 'минута', 'минуты', 'минут')}`]
  return parts.filter(Boolean).join(' ') || '0 минут'
}

export function told(robots: readonly StepId[]): string {
  const { rows } = trip(robots)
  if (robots.length === 0) return 'Правка в одну строку, а ехала почти двое суток. Работали над ней только на тёмных участках, остальное время она лежала и ждала человека.'
  if (robots.length === FOR_ROBOT.length) return 'Проверок столько же, но робот не спит и не ждёт вторника. Дольше всего правка теперь лежит у коллеги. Его роботом не заменить, зато можно прислать пять строк вместо пятисот: их прочтут сразу.'
  const slowest = [...rows].sort((a, b) => b.way.wait - a.way.wait)[0]!
  return `Быстрее, но дорога едет со скоростью самого медленного шага. Сейчас это «${slowest.name}»: ${slowest.way.text}.`
}
