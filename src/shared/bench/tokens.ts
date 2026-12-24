/** Разбор строки терминала на слова и знаки: им пользуются и учебная оболочка, и «Разбор команды». */
export interface Piece {
  text: string
  /** Чем был окружён кусок: внутри '…' ничего не подставляется, внутри "…" подставляются переменные. */
  quote: '' | "'" | '"'
}
export interface Word {
  kind: 'word'
  /** Как набрано, вместе с кавычками. */
  raw: string
  pieces: Piece[]
}
export interface Op {
  kind: 'op'
  text: '|' | '||' | '&&' | ';' | '&' | '>' | '>>' | '<' | '2>' | '2>>' | '&>' | '2>&1'
}
export type Token = Word | Op

const OPS = ['2>&1', '2>>', '&>', '2>', '>>', '||', '&&', '|', ';', '&', '>', '<'] as const

/** error - кавычка не закрыта: настоящая оболочка ждала бы продолжения. */
export function tokenize(line: string): { tokens: Token[]; error: string | null } {
  const tokens: Token[] = []
  let at = 0
  while (at < line.length) {
    if (/\s/.test(line[at]!)) {
      at++
      continue
    }
    if (line[at] === '#') break
    const op = OPS.find((text) => line.startsWith(text, at))
    if (op) {
      tokens.push({ kind: 'op', text: op })
      at += op.length
      continue
    }
    const start = at
    const pieces: Piece[] = []
    let text = ''
    const flush = () => {
      if (text) pieces.push({ text, quote: '' })
      text = ''
    }
    while (at < line.length && !/\s/.test(line[at]!)) {
      const char = line[at]!
      if (char === "'" || char === '"') {
        const end = line.indexOf(char, at + 1)
        if (end < 0) return { tokens, error: char }
        flush()
        pieces.push({ text: line.slice(at + 1, end), quote: char })
        at = end + 1
      } else if (char === '\\' && at + 1 < line.length) {
        flush()
        pieces.push({ text: line[at + 1]!, quote: "'" })
        at += 2
      } else if (char === '$' && line[at + 1] === '(') {
        // $(команда) держим одним словом, даже если внутри пробелы и трубы.
        let depth = 0
        const from = at
        at++
        do {
          if (line[at] === '(') depth++
          if (line[at] === ')') depth--
          at++
        } while (at < line.length && depth > 0)
        if (depth > 0) return { tokens, error: '(' }
        text += line.slice(from, at)
      } else if (/[|;&<>]/.test(char)) break
      else {
        text += char
        at++
      }
    }
    flush()
    tokens.push({ kind: 'word', raw: line.slice(start, at), pieces: pieces.length ? pieces : [{ text: '', quote: "'" }] })
  }
  return { tokens, error: null }
}
