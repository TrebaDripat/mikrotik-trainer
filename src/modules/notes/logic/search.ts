/**
 * Поиск по карточкам. Ищут посреди работы и как придётся: «порт занят», «docker logs», «lbcr» в чужой раскладке.
 * Подходит карточка, где есть все слова запроса; чем важнее место, где слово нашлось, тем она выше.
 */
export const plain = (text: string) => text.toLowerCase().replaceAll('ё', 'е')
const wordsOf = (text: string): string[] => plain(text).match(/[\p{L}\p{N}]+/gu) ?? []

const ENDING = /(?:ами|ями|ого|его|ому|ему|ыми|ими|ах|ях|ам|ям|ом|ем|ой|ей|ый|ий|ая|яя|ое|ее|ые|ие|ов|ев|[аяыиуюеоьй])$/

function stem(word: string): string {
  const cut = word.replace(ENDING, '')
  return cut.length >= 3 ? cut : word
}

/** Слово запроса и слово карточки об одном: «диска» и «диск», «откатить» и «откат». */
function same(asked: string, word: string): boolean {
  if (word.startsWith(stem(asked))) return true
  const short = stem(word)
  // Латинские слова склеены из кусков: imagepullbackoff - это не всё, где есть image.
  return short.length >= 5 && /[а-я]/.test(short) && asked.startsWith(short)
}

/** Слова вопроса, а не дела: «как посмотреть логи», «почему служба не стартует». Нет их в карточке - не беда. */
const LOOSE = new Set('а в во где для до есть за и из или к как кто куда ли мне можно на надо не нет но нужно о от по под почему при с сделать со так то у узнать что чтобы это посмотреть проверить'.split(' '))

/** Чем меньше, тем ближе. fields - от главного к остальному; null - какого-то слова нет нигде. */
export function rank(fields: string[], query: string): number | null {
  const sets = fields.map(wordsOf)
  let total = 0
  const all = wordsOf(query)
  const main = all.filter((word) => !LOOSE.has(word))
  for (const asked of main.length > 0 ? main : all) {
    const place = sets.findIndex((words) => words.some((word) => same(asked, word)))
    if (place < 0) return null
    total += place
  }
  // Но если «почему» стоит и в названии дела, из двух равных выше оно.
  return total - 0.1 * all.filter((word) => LOOSE.has(word) && sets[0]!.includes(word)).length
}

const EN = "`qwertyuiop[]asdfghjkl;'zxcvbnm,."
const RU = 'ёйцукенгшщзхъфывапролджэячсмитьбю'

/** Та же строка в другой раскладке: после терминала её часто забывают переключить. */
export const otherLayout = (text: string): string =>
  [...text.toLowerCase()].map((letter) => (EN.includes(letter) ? RU[EN.indexOf(letter)] : RU.includes(letter) ? EN[RU.indexOf(letter)] : letter)).join('')

export interface Found<T> {
  items: T[]
  /** Запрос в другой раскладке, если нашлось только по нему. */
  swapped?: string
}

export function search<T>(items: readonly T[], fieldsOf: (item: T) => string[], query: string): Found<T> {
  if (wordsOf(query).length === 0) return { items: [...items] }
  const by = (text: string) =>
    items
      .map((item) => ({ item, place: rank(fieldsOf(item), text) }))
      .filter((hit): hit is { item: T; place: number } => hit.place !== null)
      .sort((a, b) => a.place - b.place)
  const direct = by(query)
  const swapped = otherLayout(query.trim())
  const other = by(swapped)
  // «ва -р» случайно совпадает с началом пары слов в пояснениях, а df -h стоит в самой команде: берём то, что ближе.
  const better = other.length > 0 && other[0]!.place < (direct[0]?.place ?? Infinity)
  return better ? { items: other.map(({ item }) => item), swapped } : { items: direct.map(({ item }) => item) }
}
