/**
 * Цвет в ответах программ, как в настоящем терминале: коды ANSI. Экран рисует их цветом,
 * а задания и трубы получают текст без них.
 */
const wrap = (code: number) => (text: string) => `\u001b[${code}m${text}\u001b[0m`

export const bold = wrap(1)
export const red = wrap(31)
export const green = wrap(32)
export const yellow = wrap(33)
export const blue = wrap(34)
export const cyan = wrap(36)

// oxlint-disable-next-line no-control-regex
const CODE = /\u001b\[(\d+)m/g

export const plain = (text: string) => text.replace(CODE, '')

export interface Span {
  text: string
  /** Номер кода ANSI; 0 - обычный текст. */
  code: number
}

export function spans(text: string): Span[] {
  const parts: Span[] = []
  let at = 0
  let code = 0
  for (const match of text.matchAll(CODE)) {
    if (match.index > at) parts.push({ text: text.slice(at, match.index), code })
    code = Number(match[1])
    at = match.index + match[0].length
  }
  if (at < text.length) parts.push({ text: text.slice(at), code })
  return parts
}
