/** Два одинаковых сервера на 4 ГБ: слева программы живут в виртуальных машинах, справа в контейнерах. Числа округлены, порядок настоящий. */
export type Way = 'vm' | 'container'

export const WAYS = [
  { id: 'vm', title: 'Виртуальные машины', start: 'примерно через 30 секунд' },
  { id: 'container', title: 'Контейнеры', start: 'примерно через секунду' },
] as const satisfies readonly { id: Way; title: string; start: string }[]

/** Память сервера, МБ. */
export const TOTAL = 4000
/** Строка на картинке. Ровно столько же занимает система самого сервера: она нужна в обоих случаях. */
export const ROW = 500
export const PROGRAM = 50
/** Система, которую каждая машина носит с собой. */
export const GUEST = ROW - PROGRAM

const sizeOf = (way: Way) => (way === 'vm' ? GUEST + PROGRAM : PROGRAM)
/** Сколько программ влезет. */
export const room = (way: Way) => (TOTAL - ROW) / sizeOf(way)
export const usedBy = (way: Way, count: number) => ROW + count * sizeOf(way)

export interface State {
  count: Record<Way, number>
  /** Злодей вышел из первой программы в ядро. */
  hacked: boolean
  last: 'start' | 'hack' | { way: Way; many: boolean }
}
export const FRESH: State = { count: { vm: 3, container: 3 }, hacked: false, last: 'start' }

export const put = (state: State, way: Way, many = false): State => ({
  count: { ...state.count, [way]: many ? room(way) : Math.min(room(way), state.count[way] + 1) },
  hacked: false,
  last: { way, many },
})
export const hack = (state: State): State => ({ ...state, hacked: true, last: 'hack' })

/** Сколько программ в каждой строке памяти: машина занимает строку одна, контейнеров в неё входит десять. */
export const rowsOf = (way: Way, count: number): number[] =>
  Array.from({ length: TOTAL / ROW - 1 }, (_, row) => (way === 'vm' ? Number(row < count) : Math.max(0, Math.min(ROW / PROGRAM, count - (row * ROW) / PROGRAM))))

/** Что досталось злодею с дырой в ядре: у машин ядра разные, у контейнеров одно на всех. */
export const isTaken = (way: Way, row: number) => way === 'container' || row === 0

export function told({ count, last }: State): string {
  if (last === 'start') return 'На обоих серверах по три программы. Слева каждая привезла с собой целую систему, справа все пользуются той, что уже есть.'
  if (last === 'hack') return 'Злодей пробрался из первой программы в ядро. Слева оно у каждой машины своё, и ему досталась одна. Справа ядро общее, теперь у него весь сервер.'
  if (count.vm === room('vm') && count.container === room('container')) return `${room('vm')} программ против ${room('container')} на одинаковых серверах. Чем тяжелее сама программа, тем меньше эта разница: лишняя система весит столько же.`
  const { way } = last
  if (count[way] === room(way))
    return way === 'vm'
      ? `Больше не влезет. Сами программы заняли ${room(way) * PROGRAM} МБ, остальное ушло на ${room(way)} одинаковых систем.`
      : `${room(way)} программ, и вся свободная память досталась им. Заполни теперь соседний сервер и сравни.`
  return way === 'vm' ? `Полминуты включалась ещё одна система на ${GUEST} МБ, и только потом программа на ${PROGRAM}.` : `Система уже работает, добавилась одна программа: ${PROGRAM} МБ и около секунды.`
}
