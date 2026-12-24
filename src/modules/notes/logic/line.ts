/** Кусок строки, который человек заменяет своим: имя службы, папка, номер процесса. */
export interface Slot {
  name: string
  value: string
}

const SLOT = /«([^=»]+)=([^»]*)»/g

/** «systemctl status «служба=shop-api»» - на куски: обычный текст и места для своего. */
export function pieces(line: string): (string | Slot)[] {
  const out: (string | Slot)[] = []
  let at = 0
  for (const match of line.matchAll(SLOT)) {
    if (match.index > at) out.push(line.slice(at, match.index))
    out.push({ name: match[1]!, value: match[2]! })
    at = match.index + match[0].length
  }
  if (at < line.length) out.push(line.slice(at))
  return out
}

/** Слова строки: всё, что между пробелами, держится вместе, даже если внутри есть место для своего. */
export function words(line: string): (string | Slot)[][] {
  const out: (string | Slot)[][] = [[]]
  for (const piece of pieces(line)) {
    if (typeof piece !== 'string') out.at(-1)!.push(piece)
    else
      piece.split(' ').forEach((part, index) => {
        if (index > 0) out.push([])
        if (part) out.at(-1)!.push(part)
      })
  }
  return out
}

/** Строка, которую скопируют: вместо мест - своё, а где ничего не вписано, пример. */
export const lineOf = (line: string, own: Record<string, string> = {}): string => pieces(line).map((piece) => (typeof piece === 'string' ? piece : own[piece.name]?.trim() || piece.value)).join('')

/** Строка ответа: где в ней обведено нужное место. */
export const marks = (line: string): { text: string; on: boolean }[] => line.split(/[«»]/).map((text, index) => ({ text, on: index % 2 === 1 })).filter(({ text }) => text !== '')
