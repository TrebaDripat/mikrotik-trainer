import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import { FS_TEXT, isError, readFile } from '../fs'
import { callProgram } from '../run'
import type { Command, Result } from '../types'

export const topic = 'Помощники для скриптов'

// ---------- jq ----------

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
class JqError extends Error {}
class NotHere extends Error {}

const typeOf = (value: Json) => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value)

function field(value: Json, name: string): Json {
  if (value === null) return null
  if (typeof value !== 'object' || Array.isArray(value)) throw new JqError(`Cannot index ${typeOf(value)} with "${name}"`)
  return value[name] ?? null
}
function item(value: Json, index: number): Json {
  if (value === null) return null
  if (!Array.isArray(value)) throw new JqError(`Cannot index ${typeOf(value)} with number`)
  return value.at(index) ?? null
}
function each(value: Json): Json[] {
  if (value === null || typeof value !== 'object') throw new JqError(`Cannot iterate over ${typeOf(value)}${value === null ? '' : ` (${JSON.stringify(value)})`}`)
  return Object.values(value)
}
function length(value: Json): Json {
  if (typeof value === 'boolean') throw new JqError(`boolean (${value}) has no length`)
  return value === null ? 0 : typeof value === 'number' ? Math.abs(value) : typeof value === 'string' ? [...value].length : Object.keys(value).length
}

/** Одно звено между чертами: путь вида .items[0].name, length или keys. */
function step(values: Json[], part: string): Json[] {
  if (part === 'length') return values.map(length)
  if (part === 'keys') return values.map((value) => (value !== null && typeof value === 'object' ? (Array.isArray(value) ? [...value.keys()] : Object.keys(value).sort()) : field(value, 'keys')))
  const inside = /^map\((.+)\)$/.exec(part)
  if (inside) return values.map((value) => each(value).flatMap((one) => step([one], inside[1]!.trim())))
  if (!/^\.(?:"[^"]+"|\w+|\[-?\d*\])?(?:\.(?:"[^"]+"|\w+)|\.?\[-?\d*\])*$/.test(part)) throw new NotHere(part)
  let now = values
  for (const [, quoted, name, index] of part.matchAll(/\.(?:"([^"]+)"|([A-Za-z_]\w*))|\[(-?\d*)\]/g)) now = index === undefined ? now.map((value) => field(value, quoted ?? name ?? '')) : index === '' ? now.flatMap(each) : now.map((value) => item(value, Number(index)))
  return now
}

/** На какой колонке jq споткнулся: ответ часто оказывается не JSON, а страницей с ошибкой. */
function brokenAt(text: string): string {
  const [word = ''] = /^[^\s[\]{},:"]+/.exec(text.trimStart()) ?? []
  // Страница nginx начинается с <html> и возврата каретки: он и есть седьмой знак.
  return word ? `Invalid numeric literal at line 1, column ${word.length + 1}` : `Unfinished JSON term at EOF at line ${text.split('\n').length}, column 0`
}

const jqManual: Manual = { about: 'достаёт нужное из ответа в JSON', flags: { '-r': 'строки без кавычек', '-c': 'в одну строку' }, args: ["что достать: '.' — всё, '.status', '.[0].name', 'length'", 'из какого файла'] }
const jq: Command = {
  pkg: 'jq',
  manual: jqManual,
  run: (ctx): Result => {
    const opts = parseArgs(ctx, jqManual)
    if (isResult(opts)) return opts
    const [filter = '.', path] = opts.rest
    const file = path === undefined ? null : readFile(ctx.m, path, ctx.user)
    if (isError(file)) return { err: `jq: error: Could not open file ${path}: ${FS_TEXT[file]}\n`, code: 2 }
    const text = file?.text ?? ctx.stdin
    if (text === null) return notHere("jq ждёт JSON из трубы или файла: curl -s … | jq '.status'")
    if (text.trim() === '') return {}
    let data: Json
    try {
      data = JSON.parse(text) as Json
    } catch {
      return { err: `jq: parse error: ${brokenAt(text)}\n`, code: 2 }
    }
    try {
      const found = filter.split('|').map((part) => part.trim()).reduce(step, [data])
      return { out: found.map((value) => `${opts.has('-r') && typeof value === 'string' ? value : JSON.stringify(value, null, opts.has('-c') ? undefined : 2)}\n`).join('') }
    } catch (error) {
      if (error instanceof NotHere) return notHere(`jq здесь понимает «.», .поле, .[0].поле, .[].поле, map(.поле), length и keys, а «${error.message}» нет`)
      if (error instanceof JqError) return { err: `jq: error (at ${path ?? '<stdin>'}:${text.split('\n').length - 1}): ${error.message}\n`, code: 5 }
      throw error
    }
  },
}

// ---------- xargs и мелочи ----------

const xargsManual: Manual = {
  about: 'берёт слова из трубы и дописывает их к команде',
  flags: { '-n': 'по сколько слов за раз', '-I': 'какой знак заменить словом, обычно {}', '-r': 'ничего не запускать, если слов нет' },
  takes: ['-n', '-I'],
  args: ['какую команду', 'её ключи и слова'],
}
const xargs: Command = {
  manual: xargsManual,
  run: (ctx) => {
    let at = 0
    while (ctx.args[at]?.startsWith('-')) at += /^-[nI]$/.test(ctx.args[at]!) ? 2 : 1
    const opts = parseArgs({ name: 'xargs', args: ctx.args.slice(0, at) }, xargsManual)
    if (isResult(opts)) return opts
    const command = ctx.args.length > at ? ctx.args.slice(at) : ['echo']
    const mark = opts.get('-I')
    const lines = (ctx.stdin ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
    const words = lines.flatMap((line) => line.split(/\s+/))
    const size = Number(opts.get('-n') ?? 0) || words.length || 1
    const calls = mark !== undefined ? lines.map((line) => command.map((word) => word.replaceAll(mark, line))) : Array.from({ length: Math.ceil(words.length / size) }, (_, index) => [...command, ...words.slice(index * size, (index + 1) * size)])
    // Пустая труба не останавливает xargs: команда запустится один раз без слов.
    if (calls.length === 0 && mark === undefined && !opts.has('-r')) calls.push(command)
    let { m } = ctx
    let [out, err, code] = ['', '', 0]
    for (const call of calls) {
      const result = callProgram({ ...ctx, m }, call, { stdin: null })
      if (result.code === 127 && !result.m) return { m, out, err: `${err}xargs: ${call[0]}: No such file or directory\n`, code: 127 }
      m = result.m ?? m
      out += result.out ?? ''
      err += result.err ?? ''
      if (result.code) code = 123
    }
    return { m, out, err, code }
  },
}

const missing = (name: string): Result => ({ err: `${name}: missing operand\nTry '${name} --help' for more information.\n`, code: 1 })

const basename: Command = {
  manual: { about: 'имя файла без папок', args: ['какой путь', 'какой хвост отрезать: .sql'] },
  run: ({ args: [path, tail = ''] }) => {
    if (path === undefined) return missing('basename')
    const name = path.replace(/(.)\/+$/, '$1').split('/').at(-1) || '/'
    return { out: `${tail && name !== tail && name.endsWith(tail) ? name.slice(0, -tail.length) : name}\n` }
  },
}

const dirname: Command = {
  manual: { about: 'папка, в которой лежит файл', args: ['какой путь'] },
  run: ({ args }) => {
    if (args.length === 0) return missing('dirname')
    return { out: args.map((path) => `${/^(.*[^/])\/+[^/]+\/*$/.exec(path)?.[1] ?? (path.startsWith('/') ? '/' : '.')}\n`).join('') }
  },
}

const seq: Command = {
  manual: { about: 'печатает числа по порядку', args: ['от какого', 'до какого; если число одно, счёт идёт от единицы'] },
  run: ({ args }) => {
    if (args.length === 0) return missing('seq')
    const numbers = args.map(Number)
    const wrong = args.find((_, index) => Number.isNaN(numbers[index]!))
    if (wrong) return { err: `seq: invalid floating point argument: ‘${wrong}’\nTry 'seq --help' for more information.\n`, code: 1 }
    const [first, by, last] = numbers.length === 1 ? [1, 1, numbers[0]!] : numbers.length === 2 ? [numbers[0]!, 1, numbers[1]!] : [numbers[0]!, numbers[1]!, numbers[2]!]
    if (by === 0) return { err: `seq: invalid Zero increment value: ‘0’\nTry 'seq --help' for more information.\n`, code: 1 }
    const count = Math.max(0, Math.floor((last - first) / by) + 1)
    if (count > 1000) return notHere('больше тысячи чисел учебный экран не печатает')
    return { out: Array.from({ length: count }, (_, index) => `${first + index * by}\n`).join('') }
  },
}

export const commands: Record<string, Command> = { jq, xargs, basename, dirname, seq }
