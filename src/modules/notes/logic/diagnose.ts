import type { Symptom } from '../data/types'
import { plain, search, type Found } from './search'

/** Журнал и терминал печатают одно и то же с разными пробелами и кавычками. */
export const flat = (text: string) => plain(text).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ')

/** Есть ли в тексте этот кусок. «exit code 1» не должен находиться внутри «exit code 137». */
function holds(text: string, sign: string): boolean {
  for (let at = text.indexOf(sign); at >= 0; at = text.indexOf(sign, at + 1)) if (!/\d$/.test(sign) || !/\d/.test(text[at + sign.length] ?? '')) return true
  return false
}

const fieldsOf = (item: Symptom) => [`${item.name} ${item.gist}`, item.words, item.screen.join(' '), [item.means, ...item.causes, item.first.text].join(' ')]

/**
 * По вставленному куску журнала или по словам человека. Сначала ошибки, чьи постоянные слова есть в тексте:
 * чем длиннее совпало, тем точнее. Потом то, что нашлось обычным поиском.
 */
export function diagnose(items: readonly Symptom[], query: string): Found<Symptom> {
  const text = flat(query)
  const exact = items
    .map((item) => ({ item, weight: Math.max(0, ...item.signs.filter((sign) => holds(text, sign)).map((sign) => sign.length)) }))
    .filter(({ weight }) => weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map(({ item }) => item)
  const rest = search(items, fieldsOf, query)
  return { items: [...exact, ...rest.items.filter((item) => !exact.includes(item))], swapped: exact.length > 0 ? undefined : rest.swapped }
}
