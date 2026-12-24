/**
 * Поиск по таблицам. Ученик пишет как придётся: «вай-фай», «Wi-Fi», «маршруты», «IP > Routes».
 * Поэтому регистр, дефисы и «ё» не важны, а у русских слов отрезается окончание.
 */
const plain = (text: string) => text.toLowerCase().replaceAll('ё', 'е').replace(/[-–—]/g, '')

const ENDING = /(?:ами|ями|ого|его|ому|ему|ыми|ими|ах|ях|ам|ям|ом|ем|ой|ей|ый|ий|ая|яя|ое|ее|ые|ие|ов|ев|[аяыиуюеоьй])$/

function stem(word: string): string {
  const cut = word.replace(ENDING, '')
  return cut.length >= 3 ? cut : word
}

/** Есть ли в тексте все слова запроса, в любом порядке. Пустой запрос подходит всему. */
export function matchesQuery(text: string, query: string): boolean {
  const haystack = plain(text)
  return plain(query)
    .split(/[^\p{L}\p{N}./]+/u)
    .filter(Boolean)
    .every((word) => haystack.includes(stem(word)))
}
