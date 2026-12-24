/** Восемь жил витой пары, порядок T568B и что покажет тестер. */
export interface Wire {
  id: WireId
  name: string
  color: string
  /** Белая с цветной полоской. */
  striped: boolean
}
export type WireId = 'wo' | 'o' | 'wg' | 'b' | 'wb' | 'g' | 'wbr' | 'br'

const ORANGE = '#e8720c'
const GREEN = '#1f8a45'
const BLUE = '#2566c8'
const BROWN = '#7a4a21'

/** Сразу в верном порядке: контакты с первого по восьмой. */
export const T568B: readonly Wire[] = [
  { id: 'wo', name: 'бело-оранжевая', color: ORANGE, striped: true },
  { id: 'o', name: 'оранжевая', color: ORANGE, striped: false },
  { id: 'wg', name: 'бело-зелёная', color: GREEN, striped: true },
  { id: 'b', name: 'синяя', color: BLUE, striped: false },
  { id: 'wb', name: 'бело-синяя', color: BLUE, striped: true },
  { id: 'g', name: 'зелёная', color: GREEN, striped: false },
  { id: 'wbr', name: 'бело-коричневая', color: BROWN, striped: true },
  { id: 'br', name: 'коричневая', color: BROWN, striped: false },
]

export const wireById = (id: WireId): Wire => T568B.find((wire) => wire.id === id)!

/** Дальний конец обжат верно. Какая лампочка загорится там, когда здесь зажигают контакты 1, 2, 3… */
export const testCable = (order: readonly WireId[]): number[] => order.map((id) => T568B.findIndex((wire) => wire.id === id) + 1)

export const T568A: readonly WireId[] = ['wg', 'g', 'wo', 'b', 'wb', 'o', 'wbr', 'br']
/** На одном конце B, на другом A: старый перекрёстный кабель. */
export const isCrossover = (order: readonly WireId[]) => order.join() === T568A.join()

/** На 100 Мбит/с работают только эти контакты. Гигабит занимает все восемь. */
const FAST_PINS = [1, 2, 3, 6]

export type LinkSpeed = 'gigabit' | 'hundred' | 'none'

/** Чего ждать от гигабитных портов, если жилы на этих контактах перебиты. */
export function linkSpeed(brokenPins: readonly number[]): LinkSpeed {
  if (brokenPins.length === 0) return 'gigabit'
  return brokenPins.some((pin) => FAST_PINS.includes(pin)) ? 'none' : 'hundred'
}
