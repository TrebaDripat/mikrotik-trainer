/**
 * Шаблоны --format: {{.State.Status}}, {{json .Mounts}}, {{index .Config.Labels "имя"}} и {{range .Mounts}}…{{end}}.
 * Это маленький кусок языка шаблонов Go: ровно то, что пишут в docker inspect и docker ps.
 */
export interface Broken {
  broken: string
}
export const isBroken = (value: string | Broken): value is Broken => typeof value !== 'string'

class TemplateError extends Error {}

/** Значение печатается так, как его напечатал бы Go: списки в квадратных скобках, словари как map[…]. */
function show(value: unknown): string {
  if (value === null || value === undefined) return '<no value>'
  if (Array.isArray(value)) return `[${value.map(show).join(' ')}]`
  if (typeof value === 'object') return `map[${Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => `${key}:${show(item)}`).join(' ')}]`
  return String(value)
}

function pick(data: unknown, path: string, at: number): unknown {
  let value = data
  for (const key of path.split('.').filter(Boolean)) {
    if (value === null || typeof value !== 'object' || !(key in value)) throw new TemplateError(`template parsing error: template: :1:${at}: executing "" at <${path}>: map has no entry for key "${key}"`)
    value = (value as Record<string, unknown>)[key]
  }
  return value
}

function evaluate(expression: string, data: unknown, at: number): string {
  const [name = '', ...args] = expression.match(/"[^"]*"|\S+/g) ?? []
  if (name === 'json') return JSON.stringify(pick(data, args[0] ?? '.', at))
  if (name === 'index') {
    const [path = '.', ...keys] = args
    return show(keys.reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key.replaceAll('"', '')], pick(data, path, at)))
  }
  if (name === 'len') return String(Object.keys((pick(data, args[0] ?? '.', at) as object) ?? {}).length)
  if (name === 'upper') return show(pick(data, args[0] ?? '.', at)).toUpperCase()
  if (!name.startsWith('.')) throw new TemplateError(`template parsing error: template: :1: function "${name}" not defined`)
  return show(name === '.' ? data : pick(data, name, at))
}

function render(template: string, data: unknown): string {
  let out = ''
  let rest = template
  let at = 0
  for (let open = rest.indexOf('{{'); open >= 0; open = rest.indexOf('{{')) {
    const close = rest.indexOf('}}', open)
    if (close < 0) throw new TemplateError('template parsing error: template: :1: unclosed action')
    out += rest.slice(0, open)
    const body = rest.slice(open + 2, close).trim()
    const range = /^range\s+(?:\$\w+,\s*\$\w+\s*:=\s*)?(\.\S*)$/.exec(body)
    if (range) {
      const end = rest.indexOf('{{end}}', close)
      if (end < 0) throw new TemplateError('template parsing error: template: :1: unexpected EOF')
      const inner = rest.slice(close + 2, end)
      const list = pick(data, range[1]!, at + open + 8)
      out += Object.values((list as object | null) ?? {}).map((item) => render(inner, item)).join('')
      at += end + 7
      rest = rest.slice(end + 7)
      continue
    }
    out += evaluate(body, data, at + open + 2)
    at += close + 2
    rest = rest.slice(close + 2)
  }
  return out + rest
}

/** Заполнить шаблон для каждой записи: по строке на запись. */
export function fill(template: string, rows: unknown[]): string | Broken {
  const ready = template.replaceAll('\\t', '\t').replaceAll('\\n', '\n')
  try {
    return rows.map((row) => `${render(ready, row)}\n`).join('')
  } catch (error) {
    if (error instanceof TemplateError) return { broken: error.message }
    throw error
  }
}
