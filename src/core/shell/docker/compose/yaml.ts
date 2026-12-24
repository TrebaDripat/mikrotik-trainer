/** YAML в том объёме, в каком пишут compose.yaml: вложенность отступами, списки, строки в кавычках и короткая запись в скобках. */
export type Yaml = string | number | boolean | null | Yaml[] | { [key: string]: Yaml }
export type YamlMap = { [key: string]: Yaml }

export class YamlError extends Error {}
const fail = (line: number, text: string): never => {
  throw new YamlError(`yaml: line ${line}: ${text}`)
}

interface Row {
  indent: number
  text: string
  line: number
}

/** Убрать комментарий, но не решётку внутри кавычек. */
function withoutComment(text: string): string {
  let quote = ''
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!
    if (quote) quote = char === quote ? '' : quote
    else if ((char === '"' || char === "'") && (at === 0 || /[\s[{,:-]/.test(text[at - 1]!))) quote = char
    else if (char === '#' && (at === 0 || /\s/.test(text[at - 1]!))) return text.slice(0, at)
  }
  return text
}

const scalar = (text: string): Yaml => {
  if (/^".*"$/s.test(text)) return text.slice(1, -1).replaceAll('\\n', '\n').replaceAll('\\"', '"').replaceAll('\\\\', '\\')
  if (/^'.*'$/s.test(text)) return text.slice(1, -1).replaceAll("''", "'")
  if (text === '' || text === '~' || text === 'null') return null
  if (text === 'true' || text === 'false') return text === 'true'
  return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(text) ? Number(text) : text
}

/** Значение в одну строку: слово, строка в кавычках, [список] или {словарь}. */
function inline(text: string, line: number): Yaml {
  let at = 0
  const skip = () => {
    while (/\s/.test(text[at] ?? '')) at++
  }
  const word = (stops: string): string => {
    skip()
    const start = at
    const quote = text[at] === '"' || text[at] === "'" ? text[at]! : ''
    if (quote) {
      at++
      while (at < text.length && text[at] !== quote) at += text[at] === '\\' && quote === '"' ? 2 : 1
      if (at >= text.length) fail(line, 'found unexpected end of stream')
      at++
    } else while (at < text.length && !stops.includes(text[at]!)) at++
    return text.slice(start, at).trim()
  }
  const value = (stops: string): Yaml => {
    skip()
    if (text[at] === '[') {
      const list: Yaml[] = []
      for (at++; ; ) {
        skip()
        if (text[at] === ']') break
        if (at >= text.length) fail(line, "did not find expected ',' or ']'")
        list.push(value(',]'))
        skip()
        if (text[at] === ',') at++
        else if (text[at] !== ']') fail(line, "did not find expected ',' or ']'")
      }
      at++
      return list
    }
    if (text[at] === '{') {
      const map: YamlMap = {}
      for (at++; ; ) {
        skip()
        if (text[at] === '}') break
        if (at >= text.length) fail(line, "did not find expected ',' or '}'")
        const key = String(scalar(word(':,}')))
        skip()
        if (text[at] === ':') {
          at++
          map[key] = value(',}')
        } else map[key] = null
        skip()
        if (text[at] === ',') at++
        else if (text[at] !== '}') fail(line, "did not find expected ',' or '}'")
      }
      at++
      return map
    }
    return scalar(word(stops))
  }
  if (/^[&*]\w/.test(text)) throw new YamlError(`тренажёр: строка ${line}: ссылки через & и * учебный Compose не читает`)
  const ready = value('')
  skip()
  if (at < text.length) fail(line, 'did not find expected key')
  return ready
}

const KEY = /^("[^"]*"|'[^']*'|[^\s"'[{&*#|>-][^:]*?|-[^\s:][^:]*?)\s*:(?:\s+(.*))?$/

export function parseYaml(source: string): Yaml {
  const raw = source.split('\n')
  const rows: Row[] = raw.flatMap((text, index) => {
    const clean = withoutComment(text.replace(/\r$/, '')).trimEnd()
    if (clean.trim() === '' || clean.trim() === '---') return []
    if (/^ *\t/.test(clean)) fail(index + 1, 'found character that cannot start any token')
    return [{ indent: clean.length - clean.trimStart().length, text: clean.trim(), line: index + 1 }]
  })
  let at = 0

  /** Текст блоком после | или >: переносы строк в первом случае остаются. */
  const block = (parent: number, folded: boolean): string => {
    const first = rows[at]
    if (!first || first.indent <= parent) return ''
    const lines: string[] = []
    let line = first.line - 1
    for (; line < raw.length && (raw[line]!.trim() === '' || raw[line]!.search(/\S/) >= first.indent); line++) lines.push(raw[line]!.slice(first.indent))
    while (rows[at] && rows[at]!.line <= line) at++
    return `${lines.join(folded ? ' ' : '\n').trimEnd()}\n`
  }

  const after = (row: Row, rest: string | undefined, indent: number): Yaml => {
    if (rest !== undefined && /^[|>][+-]?$/.test(rest)) return block(indent, rest.startsWith('>'))
    if (rest) {
      const next = rows[at]
      if (next && next.indent > indent) {
        if (KEY.test(next.text) || next.text.startsWith('- ')) fail(next.line, 'mapping values are not allowed in this context')
        // Длинное значение перенесли на следующую строку.
        at++
        return inline(`${rest} ${next.text}`, row.line)
      }
      return inline(rest, row.line)
    }
    const next = rows[at]
    if (!next) return null
    // Список под ключом можно писать и без отступа.
    if (next.indent > indent || (next.indent === indent && /^-(\s|$)/.test(next.text))) return node(next.indent)
    return null
  }

  const node = (indent: number): Yaml => {
    if (/^-(\s|$)/.test(rows[at]!.text)) {
      const list: Yaml[] = []
      while (rows[at] && rows[at]!.indent === indent && /^-(\s|$)/.test(rows[at]!.text)) {
        const row = rows[at]!
        const rest = row.text.slice(1).trimStart()
        if (KEY.test(rest) && !/^["']/.test(rest)) {
          // «- имя: значение»: словарь начинается прямо на строке с чёрточкой.
          rows[at] = { ...row, indent: indent + row.text.length - rest.length, text: rest }
          list.push(node(rows[at]!.indent))
        } else {
          at++
          list.push(rest === '' ? (rows[at] && rows[at]!.indent > indent ? node(rows[at]!.indent) : null) : after(row, rest, indent))
        }
      }
      if (rows[at] && rows[at]!.indent > indent) fail(rows[at]!.line, "did not find expected '-' indicator")
      return list
    }
    const map: YamlMap = {}
    while (rows[at] && rows[at]!.indent === indent) {
      const row = rows[at]!
      const match = KEY.exec(row.text)
      if (!match) {
        if (indent === 0 && rows.length === 1) {
          at++
          return inline(row.text, row.line)
        }
        return fail(row.line, /^-(\s|$)/.test(row.text) ? 'did not find expected key' : "could not find expected ':'")
      }
      at++
      const key = match[1]!.replace(/^(["'])(.*)\1$/, '$2')
      if (key in map) fail(row.line, `mapping key "${key}" already defined`)
      map[key] = after(row, match[2], indent)
    }
    if (rows[at] && rows[at]!.indent > indent) fail(rows[at]!.line, 'did not find expected key')
    return map
  }

  if (rows.length === 0) return null
  const ready = node(rows[0]!.indent)
  if (rows[at]) fail(rows[at]!.line, 'did not find expected key')
  return ready
}

const plain = (value: Yaml): string => {
  if (typeof value !== 'string') return String(value)
  return value === '' || /^[\d.]+$|^(true|false|null|yes|no|on|off|~)$|^[\s&*!|>%@`"'[\]{}#,?-]|: |\s#|:$|^\d+:\d+/i.test(value) ? JSON.stringify(value) : value
}

/** Обратно в текст: так печатает docker compose config. */
export function toYaml(value: Yaml, indent = 0): string {
  const pad = ' '.repeat(indent)
  if (Array.isArray(value)) return value.map((item) => (typeof item === 'object' && item !== null ? `${pad}- ${toYaml(item, indent + 2).trimStart()}` : `${pad}- ${plain(item)}\n`)).join('')
  if (typeof value === 'object' && value !== null)
    return Object.entries(value)
      .map(([key, item]) => (typeof item === 'object' && item !== null ? (Object.keys(item).length === 0 ? `${pad}${key}: ${Array.isArray(item) ? '[]' : '{}'}\n` : `${pad}${key}:\n${toYaml(item, indent + 2)}`) : `${pad}${key}: ${plain(item)}\n`))
      .join('')
  return `${pad}${plain(value)}\n`
}
