/**
 * Маленький читатель YAML: понимает «ключ: значение», «ключ:» и «- значение».
 * Устроен так же, как PyYAML, поэтому и ошибается теми же словами: сверено с ним на случайных отступах.
 */
export type Line = { kind: 'key'; key: string; value?: string } | { kind: 'item'; value: string }

export const FILE_NAME = 'deploy.yaml'
export const LINES: readonly Line[] = [
  { kind: 'key', key: 'api' },
  { kind: 'key', key: 'version', value: '1.4.2' },
  { kind: 'key', key: 'env' },
  { kind: 'key', key: 'DB_HOST', value: 'db' },
  { kind: 'key', key: 'DB_PORT', value: '5432' },
  { kind: 'key', key: 'servers' },
  { kind: 'item', value: 'shop-1' },
  { kind: 'item', value: 'shop-2' },
]
/** Сколько пробелов перед каждой строкой, пока ничего не двигали. */
export const RIGHT: readonly number[] = [0, 2, 2, 4, 4, 2, 4, 4]
export const MAX_INDENT = 8

export const textOf = (line: Line): string => (line.kind === 'item' ? `- ${line.value}` : line.value === undefined ? `${line.key}:` : `${line.key}: ${line.value}`)

export type Node =
  | { kind: 'map'; entries: { key: string; node: Node; line: number }[] }
  | { kind: 'list'; items: { node: Node; line: number }[] }
  /** glued - строки файла, которые приклеились к значению. null - значения нет. */
  | { kind: 'scalar'; text: string | null; glued: number[] }

export interface Failure {
  /** glue - строку приняли за продолжение прошлой, level - она не встала вровень ни с кем. */
  why: 'glue' | 'level'
  /** Номер строки с единицы, на которой программа споткнулась. */
  line: number
  message: string[]
}
export type Reading = { ok: true; root: Node } | { ok: false; failure: Failure }

interface Token {
  type: '<block mapping start>' | '<block sequence start>' | '<block end>' | '-' | 'key' | 'scalar' | 'stop'
  line: number
  column: number
  text?: string
  glued?: number[]
  /** Дальше прочитать нельзя. Скажет об этом разбор, когда дойдёт сюда: ошибка раньше по файлу важнее. */
  failure?: Failure
}

class Stop extends Error {
  failure: Failure
  constructor(failure: Failure) {
    super(failure.message.join('\n'))
    this.failure = failure
  }
}
const place = (line: number, column: number) => `  in "${FILE_NAME}", line ${line + 1}, column ${column + 1}`

/** Строки в знаки: где открылась и где закрылась вложенность. */
function scan(indents: readonly number[]): Token[] {
  const tokens: Token[] = []
  const outer: number[] = []
  let indent = -1
  const enter = (type: Token['type'], line: number, column: number) => {
    if (indent >= column) return
    outer.push(indent)
    indent = column
    tokens.push({ type, line, column })
  }
  for (let at = 0; at < LINES.length; at++) {
    const line = LINES[at]!
    const column = indents[at]!
    while (indent > column) {
      tokens.push({ type: '<block end>', line: at, column })
      indent = outer.pop()!
    }
    if (line.kind === 'key') {
      enter('<block mapping start>', at, column)
      tokens.push({ type: 'key', line: at, column, text: line.key })
      if (line.value === undefined) continue
    } else {
      enter('<block sequence start>', at, column)
      tokens.push({ type: '-', line: at, column })
    }
    // Значение без кавычек тянется дальше, пока следующие строки стоят правее.
    let text = line.value!
    const glued: number[] = []
    const start = at
    for (let next = LINES[at + 1]; next && indents[at + 1]! > indent; next = LINES[at + 1]) {
      at++
      if (next.kind === 'key') {
        const colon = indents[at]! + next.key.length
        return [...tokens, { type: 'scalar', line: start, column, text, glued }, { type: 'stop', line: at, column: colon, failure: { why: 'glue', line: at + 1, message: ['mapping values are not allowed here', place(at, colon)] } }]
      }
      text += ` ${textOf(next)}`
      glued.push(at)
    }
    tokens.push({ type: 'scalar', line: start, column, text, glued })
  }
  for (; indent >= 0; indent = outer.pop()!) tokens.push({ type: '<block end>', line: LINES.length, column: 0 })
  return tokens
}

/** Прочитать файл с такими отступами. */
export function read(indents: readonly number[]): Reading {
  try {
    const tokens = scan(indents)
    let at = 0
    const empty: Node = { kind: 'scalar', text: null, glued: [] }
    const peek = (): Token => {
      const token = tokens[at]!
      if (token.failure) throw new Stop(token.failure)
      return token
    }

    const refuse = (what: string | null, from: Token | null, expected: string): never => {
      const token = peek()
      const message = [`${expected}, but found '${token.type}'`, place(token.line, token.column)]
      throw new Stop({ why: 'level', line: token.line + 1, message: what && from ? [what, place(from.line, from.column), ...message] : message })
    }

    const node = (): Node => {
      const token = peek()
      if (token.type === '<block mapping start>') {
        at++
        const entries: { key: string; node: Node; line: number }[] = []
        while (peek().type === 'key') {
          const key = tokens[at++]!
          const value = peek().type
          entries.push({ key: key.text!, line: key.line, node: value === 'key' || value === '<block end>' ? empty : value === '-' ? { kind: 'list', items: items() } : node() })
        }
        if (peek().type !== '<block end>') refuse('while parsing a block mapping', token, 'expected <block end>')
        at++
        return { kind: 'map', entries }
      }
      if (token.type === '<block sequence start>') {
        at++
        const list = items()
        if (peek().type !== '<block end>') refuse('while parsing a block collection', token, 'expected <block end>')
        at++
        return { kind: 'list', items: list }
      }
      at++
      return { kind: 'scalar', text: token.text!, glued: token.glued! }
    }
    const items = () => {
      const list: { node: Node; line: number }[] = []
      while (peek().type === '-') {
        const { line } = tokens[at++]!
        list.push({ line, node: node() })
      }
      return list
    }

    const root = node()
    if (at < tokens.length) refuse(null, null, "expected '<document start>'")
    return { ok: true, root }
  } catch (error) {
    if (error instanceof Stop) return { ok: false, failure: error.failure }
    throw error
  }
}

// ---------- что из этого следует ----------

export interface JsonLine {
  text: string
  /** Из какой строки файла получилась, с нуля. */
  from?: number
}
const scalarJson = (text: string | null) => (text === null ? 'null' : /^\d+$/.test(text) ? text : JSON.stringify(text))

/** То же самое скобками: так это видит программа. */
export function toJson(root: Node): JsonLine[] {
  const lines: JsonLine[] = []
  const put = (node: Node, depth: number, before: string, after: string, from?: number) => {
    const pad = '  '.repeat(depth)
    if (node.kind === 'scalar') lines.push({ text: `${pad}${before}${scalarJson(node.text)}${after}`, from })
    else if (node.kind === 'list') lines.push({ text: `${pad}${before}[${node.items.map((item) => (item.node.kind === 'scalar' ? scalarJson(item.node.text) : '…')).join(', ')}]${after}`, from })
    else {
      lines.push({ text: `${pad}${before}{`, from })
      node.entries.forEach((entry, index) => put(entry.node, depth + 1, `${JSON.stringify(entry.key)}: `, index < node.entries.length - 1 ? ',' : '', entry.line))
      lines.push({ text: `${pad}}${after}` })
    }
  }
  put(root, 0, '', '')
  return lines
}

/** Строка файла - дорога к ней: 4 → api.env.DB_PORT. Приклеенных строк здесь нет. */
export function pathsOf(root: Node): Map<number, string[]> {
  const paths = new Map<number, string[]>()
  const walk = (node: Node, path: string[]) => {
    if (node.kind === 'map')
      for (const entry of node.entries) {
        paths.set(entry.line, [...path, entry.key])
        walk(entry.node, [...path, entry.key])
      }
    if (node.kind === 'list')
      node.items.forEach((item, index) => {
        paths.set(item.line, [...path, String(index)])
        walk(item.node, [...path, String(index)])
      })
  }
  walk(root, [])
  return paths
}

const original = pathsOf((read(RIGHT) as { ok: true; root: Node }).root)
const name = (line: number) => {
  const found = LINES[line]!
  return `\`${found.kind === 'key' ? found.key : textOf(found)}\``
}
const where = (path: string[]) => (path.length === 1 ? 'на самом верху' : `внутри \`${path.slice(0, -1).join('.')}\``)
const names = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} и ${words.at(-1)}`)

/** Что случилось с файлом, словами. */
export function verdict(indents: readonly number[]): { tone: 'same' | 'moved' | 'broken'; text: string } {
  const reading = read(indents)
  if (!reading.ok) {
    const { why, line } = reading.failure
    if (why === 'glue') return { tone: 'broken', text: `Строка ${line} правее той, что над ней, и программа приняла её за продолжение прошлого значения. А в значении двоеточия быть не может. Дальше она читать отказалась.` }
    if (LINES[line - 1]!.kind === 'item') return { tone: 'broken', text: `Строка ${line} — пункт списка, но списка с таким отступом здесь нет. Дальше программа читать отказалась.` }
    return { tone: 'broken', text: `Для строки ${line} нет места: коробки с таким отступом не было или она уже закрылась. Дальше программа читать отказалась.` }
  }
  const paths = pathsOf(reading.root)
  const stuck = LINES.findIndex((_, line) => !paths.has(line))
  if (stuck > 0) return { tone: 'moved', text: `Ошибки нет, но строка ${name(stuck)} приклеилась к прошлой: вышел один сервер с именем \`shop-1 - shop-2\`. На такой выкатка и поедет.` }
  const moved = LINES.flatMap((_, line) => (paths.get(line)!.join('.') === original.get(line)!.join('.') ? [] : [line]))
  if (moved.length === 0) {
    const shifted = indents.some((indent, line) => indent !== RIGHT[line])
    return { tone: 'same', text: shifted ? 'Пробелов стало другое число, а смысл прежний: важно только, кто правее кого и кто с кем вровень.' : 'Что правее, то внутри. Выбери строку и сдвинь её на пробел, потом ещё на один.' }
  }
  // Дети едут вместе с родителем: называть их отдельно незачем.
  const heads = moved.filter((line) => !moved.some((other) => other < line && original.get(line)!.join('.').startsWith(`${original.get(other)!.join('.')}.`)))
  const was = heads.map((line) => `\`${original.get(line)!.join('.')}\``)
  const now = where(paths.get(heads[0]!)!)
  if (heads.length === 1) return { tone: 'moved', text: `Ошибки нет, файл читается. Но ${name(heads[0]!)}${moved.length > 1 ? ' вместе со всем, что ниже,' : ''} теперь не ${where(original.get(heads[0]!)!)}, а ${now}. Программа ищет ${was[0]}, а там пусто.` }
  return { tone: 'moved', text: `Ошибки нет, файл читается. Но ${names(heads.map(name))} теперь ${heads.every((line) => where(paths.get(line)!) === now) ? now : 'на новых местах'}. Программа ищет ${names(was)}, а там пусто.` }
}
