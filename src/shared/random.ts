/** Перемешивание, которое не меняется от показа к показу: порядок зависит только от текста вопроса. */
export function seedOf(text: string): number {
  let seed = 2166136261
  for (const char of text) seed = Math.imul(seed ^ char.codePointAt(0)!, 16777619)
  return seed >>> 0
}

/** Случайные числа из зерна: mulberry32. */
export function randomFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Номера от 0 до length - 1 вперемешку. */
export function shuffled(length: number, key: string | number): number[] {
  const random = randomFrom(typeof key === 'number' ? key : seedOf(key))
  const order = Array.from({ length }, (_, index) => index)
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j]!, order[i]!]
  }
  return order
}

/** То же, но верный порядок не выпадает никогда: иначе расставлять было бы нечего. */
export function scrambled(length: number, key: string): number[] {
  const order = shuffled(length, key)
  return length > 1 && order.every((value, index) => value === index) ? [...order.slice(1), order[0]!] : order
}
