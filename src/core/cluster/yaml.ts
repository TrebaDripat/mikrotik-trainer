/** Небольшой разбор YAML: столько, сколько нужно манифестам. Ошибки - теми же словами, что у настоящего разборщика. */
export type Yaml = null | boolean | number | string | Yaml[] | { [key: string]: Yaml }

export class YamlError extends Error {}
function fail(line: number, text: string): never {
  throw new YamlError(`yaml: line ${line}: ${text}`)
}

interface Line {
  no: number
  indent: number
  text: string
}

/** Строка без примечания. Решётка внутри кавычек примечанием не считается. */
function bare(line: string): string {
  let quote = ''
  for (let at = 0; at < line.length; at++) {
    const char = line[at]!
    if (quote) {
      if (char === '\\' && quote === '"') at++
      else if (char === quote) quote = ''
    } else if ((char === '"' || char === "'") && /(^|[\s:,[{-])$/.test(line.slice(0, at))) quote = char
    else if (char === '#' && (at === 0 || /\s/.test(line[at - 1]!))) return line.slice(0, at).trimEnd()
  }
  return line.trimEnd()
}

const ITEM = /^-(\s|$)/
const unescape = (text: string) => text.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, code: string) => (code[0] === 'u' ? String.fromCharCode(parseInt(code.slice(1), 16)) : (({ n: '\n', t: '\t', r: '\r', '0': '\0' }) as Record<string, string>)[code] ?? code))

/** Ключ и всё, что после двоеточия; null - это не пара. */
function pairOf(text: string): { key: string; rest: string } | null {
  const quoted = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)')\s*:(?:\s+(.*))?$/.exec(text)
  if (quoted) return { key: quoted[1] !== undefined ? unescape(quoted[1]) : quoted[2]!.replaceAll("''", "'"), rest: quoted[3] ?? '' }
  const plain = /^((?:[^\s"'[\]{}&*!|>%@`#,-]|-\S).*?)\s*:(?:\s+(.*))?$/.exec(text)
  return plain ? { key: plain[1]!, rest: plain[2] ?? '' } : null
}

/** Что значит слово без кавычек: число, да-нет или просто текст. */
export function scalar(text: string): Yaml {
  if (/^(|~|null|Null|NULL)$/.test(text)) return null
  if (/^(y|Y|yes|Yes|YES|true|True|TRUE|on|On|ON)$/.test(text)) return true
  if (/^(n|N|no|No|NO|false|False|FALSE|off|Off|OFF)$/.test(text)) return false
  if (/^[-+]?0[0-7]+$/.test(text)) return parseInt(text, 8)
  return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text) ? Number(text) : text
}

function quoted(text: string, no: number): string {
  const double = /^"((?:[^"\\]|\\.)*)"$/.exec(text)
  if (double) return unescape(double[1]!)
  const single = /^'((?:[^']|'')*)'$/.exec(text)
  if (single) return single[1]!.replaceAll("''", "'")
  return fail(no, /^(["']).*\1/.test(text) ? 'did not find expected key' : 'found unexpected end of stream')
}

/** Запись в скобках: {name: api} и [80, 443]. */
function flow(text: string, no: number): Yaml {
  let at = 0
  const skip = () => {
    while (/\s/.test(text[at] ?? '')) at++
  }
  const word = (): Yaml => {
    const string = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')/.exec(text.slice(at))?.[0]
    if (string) {
      at += string.length
      return quoted(string, no)
    }
    const start = at
    while (at < text.length && !/[,[\]{}]/.test(text[at]!) && !(text[at] === ':' && /^[\s,[\]{}]?$/.test(text[at + 1] ?? ''))) at++
    return scalar(text.slice(start, at).trim())
  }
  const value = (): Yaml => {
    skip()
    const open = text[at]
    if (open !== '{' && open !== '[') return word()
    at++
    const list: Yaml[] = []
    const map: { [key: string]: Yaml } = {}
    const close = open === '{' ? '}' : ']'
    for (;;) {
      skip()
      if (text[at] === close) {
        at++
        return open === '{' ? map : list
      }
      if (open === '[') list.push(value())
      else {
        const key = String(word())
        skip()
        if (text[at] === ':') {
          at++
          map[key] = value()
        } else map[key] = null
      }
      skip()
      if (text[at] === ',') at++
      else if (text[at] !== close) fail(no, `did not find expected ',' or '${close}'`)
    }
  }
  const result = value()
  skip()
  return at < text.length ? fail(no, 'did not find expected key') : result
}
const closed = (text: string) => {
  const clean = text.replace(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'/g, '')
  return (clean.match(/[[{]/g)?.length ?? 0) <= (clean.match(/[\]}]/g)?.length ?? 0)
}

/** Один документ. first - номер его первой строки в файле. */
function document(lines: string[], first: number): Yaml {
  const raw = [...lines]
  let at = 0
  const peek = (): Line | null => {
    for (; at < raw.length; at++) {
      const text = bare(raw[at]!)
      if (text.trim() === '') continue
      const indent = text.search(/\S/)
      if (text.slice(0, indent).includes('\t')) fail(first + at, 'found character that cannot start any token')
      return { no: first + at, indent, text: text.slice(indent) }
    }
    return null
  }

  /** Текст после «|» и «>»: всё, что стоит глубже ключа. */
  const block = (style: string, chomp: string, indent: number): string => {
    const body: string[] = []
    let own = -1
    for (; at < raw.length; at++) {
      const line = raw[at]!
      const depth = line.search(/\S/)
      if (depth < 0) {
        body.push('')
        continue
      }
      if (depth <= indent) break
      if (own < 0) own = depth
      body.push(line.slice(Math.min(own, depth)))
    }
    while (body.at(-1) === '') body.pop()
    return `${body.join(style === '|' ? '\n' : ' ')}${chomp === '-' ? '' : '\n'}`
  }

  const inline = (text: string, no: number, indent: number): Yaml => {
    const head = /^([|>])([+-]?)$/.exec(text)
    if (head) return block(head[1]!, head[2]!, indent)
    if (/^[[{]/.test(text)) {
      let whole = text
      while (!closed(whole) && at < raw.length) whole += ` ${bare(raw[at++]!).trim()}`
      return flow(whole, no)
    }
    if (/^["']/.test(text)) return quoted(text, no)
    if (/^[&*!]/.test(text)) fail(no, 'тренажёр: ссылки и метки YAML (&, *, !) здесь не разбираются')
    if (/^[%@`]/.test(text)) fail(no, 'found character that cannot start any token')
    if (/:(\s|$)/.test(text)) fail(no, 'mapping values are not allowed in this context')
    return scalar(text)
  }

  const mapping = (indent: number): Yaml => {
    const map: { [key: string]: Yaml } = {}
    let nested = false
    for (let line = peek(); line && line.indent >= indent; line = peek()) {
      const pair = pairOf(line.text)
      if (line.indent > indent) fail(line.no, nested ? 'did not find expected key' : pair ? 'mapping values are not allowed in this context' : "could not find expected ':'")
      if (ITEM.test(line.text)) fail(line.no, 'did not find expected key')
      if (!pair) return fail(line.no, "could not find expected ':'")
      if (Object.hasOwn(map, pair.key)) throw new YamlError(`yaml: unmarshal errors:\n  line ${line.no}: key ${JSON.stringify(pair.key)} already set in map`)
      at++
      nested = pair.rest === ''
      const next = nested ? peek() : null
      map[pair.key] = !nested ? inline(pair.rest, line.no, indent) : next && (next.indent > indent || (next.indent === indent && ITEM.test(next.text))) ? node(indent) : null
    }
    return map
  }

  const sequence = (indent: number, parent: number): Yaml => {
    const list: Yaml[] = []
    for (let line = peek(); line && line.indent >= indent; line = peek()) {
      if (line.indent > indent) fail(line.no, "did not find expected '-' indicator")
      if (!ITEM.test(line.text)) {
        // Список может стоять на одном отступе со своим ключом: тогда здесь начинается следующий ключ.
        if (indent === parent) break
        fail(line.no, "did not find expected '-' indicator")
      }
      const rest = line.text.slice(1).trimStart()
      if (rest === '') {
        at++
        const next = peek()
        list.push(next && next.indent > indent ? node(indent) : null)
        continue
      }
      if (ITEM.test(rest) || pairOf(rest)) {
        // Дальше строка живёт как обычная, только без дефиса.
        raw[at] = `${raw[at]!.slice(0, indent)} ${raw[at]!.slice(indent + 1)}`
        list.push(node(indent))
      } else {
        at++
        list.push(inline(rest, line.no, indent))
      }
    }
    return list
  }

  const node = (parent: number): Yaml => {
    const line = peek()
    if (!line) return null
    if (ITEM.test(line.text)) return sequence(line.indent, parent)
    if (pairOf(line.text)) return mapping(line.indent)
    at++
    return inline(line.text, line.no, parent)
  }

  const result = node(-1)
  const extra = peek()
  return extra ? fail(extra.no, 'did not find expected <document start>') : result
}

/** Все документы файла: их разделяет строка «---». Пустые пропускаются. */
export function parseYaml(source: string): Yaml[] {
  const docs: { lines: string[]; first: number }[] = [{ lines: [], first: 1 }]
  source
    .replaceAll('\r', '')
    .split('\n')
    .forEach((line, index) => {
      if (/^---(\s|$)/.test(line)) docs.push({ lines: [], first: index + 2 })
      else docs.at(-1)!.lines.push(line)
    })
  return docs.map(({ lines, first }) => document(lines, first)).filter((doc) => doc !== null)
}

/** Слово так, чтобы его прочитали обратно тем же самым: "5432" в кавычках остаётся текстом. */
function plain(value: Yaml): string {
  if (Array.isArray(value)) return '[]'
  if (value !== null && typeof value === 'object') return '{}'
  if (typeof value !== 'string') return String(value)
  if (value === '' || scalar(value) !== value) return JSON.stringify(value)
  return /^[\s?:,[\]{}#&*!|>'"%@`]|^-(\s|$)|:(\s|$)|\s#|\s$/.test(value) ? `'${value.replaceAll("'", "''")}'` : value
}
const isDeep = (value: Yaml) => value !== null && typeof value === 'object' && Object.keys(value).length > 0

/** Напечатать, как kubectl -o yaml: ключи по алфавиту, список на отступе своего ключа. */
export function toYaml(value: Yaml, indent = 0): string {
  const pad = ' '.repeat(indent)
  if (Array.isArray(value)) return value.map((item) => (isDeep(item) ? `${pad}- ${toYaml(item, indent + 2).slice(indent + 2)}` : `${pad}- ${plain(item)}\n`)).join('')
  if (value === null || typeof value !== 'object') return `${pad}${plain(value)}\n`
  return Object.keys(value)
    .sort()
    .map((key) => {
      const item = value[key]!
      const name = `${pad}${plain(key)}:`
      if (isDeep(item)) return `${name}\n${toYaml(item, Array.isArray(item) ? indent : indent + 2)}`
      if (typeof item !== 'string' || !item.includes('\n')) return `${name} ${plain(item)}\n`
      const body = item.replace(/\n$/, '').split('\n')
      return `${name} |${item.endsWith('\n') ? '' : '-'}\n${body.map((line) => (line ? `${pad}  ${line}\n` : '\n')).join('')}`
    })
    .join('')
}
