import { red } from '@/shared/bench/ansi'
import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs, type Opts } from '../args'
import { childrenOf, find, FS_TEXT, isError, join, readFile, writeFile } from '../fs'
import type { Command, Ctx, Machine, Result } from '../types'

export const topic = 'Текст и поиск'

const command = (manual: Manual, run: (ctx: Ctx, opts: Opts) => Result): Command => ({
  manual,
  run: (ctx) => {
    const opts = parseArgs(ctx, manual)
    return isResult(opts) ? opts : run(ctx, opts)
  },
})

const linesOf = (text: string) => (text === '' ? [] : text.replace(/\n$/, '').split('\n'))
const joined = (lines: string[]) => lines.map((line) => `${line}\n`).join('')

/** Файлы из аргументов, а без них - ввод из трубы. */
function sources({ m, user, stdin, name }: Ctx, files: string[]): { list: { file: string; text: string }[]; err: string } {
  if (files.length === 0) return { list: [{ file: '', text: stdin ?? '' }], err: '' }
  const list: { file: string; text: string }[] = []
  let err = ''
  for (const file of files) {
    if (file === '-') {
      list.push({ file, text: stdin ?? '' })
      continue
    }
    const node = readFile(m, file, user)
    if (!isError(node)) list.push({ file, text: node.text })
    else if (name === 'head' || name === 'tail') err += node === 'EISDIR' ? `${name}: error reading '${file}': ${FS_TEXT[node]}\n` : `${name}: cannot open '${file}' for reading: ${FS_TEXT[node]}\n`
    else err += `${name}: ${file}: ${node === 'EISDIR' && name === 'wc' ? 'Is a directory' : FS_TEXT[node]}\n`
  }
  return { list, err }
}

/** head и tail понимают ещё и короткую запись: head -20. */
const shortCount = (args: string[]) => args.flatMap((word) => (/^-\d+$/.test(word) ? ['-n', word.slice(1)] : [word]))

const edge = (which: 'head' | 'tail', manual: Manual): Command => ({
  manual,
  run: (ctx) => {
    const opts = parseArgs({ name: ctx.name, args: shortCount(ctx.args) }, manual)
    if (isResult(opts)) return opts
    const count = Math.abs(Number(opts.get('-n') ?? 10))
    if (Number.isNaN(count)) return { err: `${which}: invalid number of lines: ‘${opts.get('-n')}’\n`, code: 1 }
    const { list, err } = sources(ctx, opts.rest)
    let out = ''
    list.forEach(({ file, text }, index) => {
      if (list.length > 1) out += `${index > 0 ? '\n' : ''}==> ${file} <==\n`
      const lines = linesOf(text)
      out += joined(which === 'head' ? lines.slice(0, count) : count === 0 ? [] : lines.slice(-count))
    })
    if (which === 'tail' && opts.has('-f', '-F')) out += '^C\nтренажёр: tail -f ждал бы новых строк, пока не нажмёшь Ctrl+C\n'
    return { out, err, code: err ? 1 : 0 }
  },
})

/** Образец grep: обычные выражения почти те же, что в JavaScript. */
function pattern(text: string, opts: Opts): RegExp | null {
  const body = opts.has('-F') ? text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : opts.has('-E') ? text : text.replace(/\\([|+?(){}])/g, '§$1').replace(/[|+?(){}]/g, '\\$&').replace(/§\\([|+?(){}])/g, '$1')
  try {
    return new RegExp(opts.has('-w') ? `\\b(?:${body})\\b` : body, opts.has('-i') ? 'gi' : 'g')
  } catch {
    return null
  }
}

/** Файлы внутри папки. По ссылкам заходит только -R, с -r они пропускаются. */
function walk(m: Machine, path: string, shown: string, user: string, links: boolean): string[] {
  const found = find(m, path, user)
  if (isError(found)) return []
  if (found.node.kind !== 'dir') return [shown]
  return childrenOf(m.disk, found.path).flatMap((name) => (!links && m.disk[join(found.path, name)]?.kind === 'link' ? [] : walk(m, join(found.path, name), `${shown.replace(/\/$/, '')}/${name}`, user, links)))
}

const grep = command(
  {
    about: 'находит строки, где есть нужное слово',
    flags: { '-i': 'большие и малые буквы не важны', '-n': 'с номерами строк', '-r': 'по всем файлам в папке', '-v': 'наоборот: строки без этого слова', '-c': 'только посчитать строки', '-l': 'только имена файлов', '-w': 'слово целиком', '-E': 'расширенный образец: a|b', '-F': 'слово буква в букву', '-A': 'и столько строк после', '-B': 'и столько строк до', '-C': 'и столько строк вокруг', '-o': 'только совпавший кусок', '-h': 'без имён файлов', '-R': 'то же, что -r' },
    takes: ['-A', '-B', '-C'],
    args: ['что искать', 'где искать'],
  },
  (ctx, opts) => {
    const [text, ...targets] = opts.rest
    if (text === undefined) return { err: "Usage: grep [OPTION]... PATTERNS [FILE]...\nTry 'grep --help' for more information.\n", code: 2 }
    const rule = pattern(text, opts)
    if (!rule) return { err: `grep: Invalid regular expression\n`, code: 2 }
    const deep = opts.has('-r', '-R')
    let err = ''
    const files = deep ? (targets.length > 0 ? targets : ['.']).flatMap((target) => walk(ctx.m, target, target, ctx.user, opts.has('-R'))) : targets
    const list: { file: string; text: string }[] = []
    if (files.length === 0 && !deep) list.push({ file: '', text: ctx.stdin ?? '' })
    for (const file of files) {
      const node = readFile(ctx.m, file, ctx.user)
      if (!isError(node)) list.push({ file, text: node.text })
      else err += `grep: ${file}: ${FS_TEXT[node]}\n`
    }
    const named = !opts.has('-h') && (deep || targets.length > 1)
    const before = Number(opts.get('-B', '-C') ?? 0)
    const after = Number(opts.get('-A', '-C') ?? 0)
    let out = ''
    let hits = 0
    for (const { file, text: body } of list) {
      const lines = linesOf(body)
      const matched = lines.flatMap((line, index) => (new RegExp(rule.source, rule.flags).test(line) !== opts.has('-v') ? [index] : []))
      hits += matched.length
      if (opts.has('-l')) {
        if (matched.length > 0) out += `${file}\n`
        continue
      }
      if (opts.has('-c')) {
        out += `${named ? `${file}:` : ''}${matched.length}\n`
        continue
      }
      const shown = new Set(matched.flatMap((index) => Array.from({ length: before + after + 1 }, (_, shift) => index - before + shift)))
      let previous = -1
      for (const index of [...shown].filter((at) => at >= 0 && at < lines.length).sort((a, b) => a - b)) {
        if ((before || after) && previous >= 0 && index > previous + 1) out += '--\n'
        previous = index
        const hit = matched.includes(index)
        const mark = hit ? ':' : '-'
        const line = lines[index]!
        const prefix = `${named ? `${file}${mark}` : ''}${opts.has('-n') ? `${index + 1}${mark}` : ''}`
        if (opts.has('-o') && hit) out += [...line.matchAll(rule)].map(([part]) => `${prefix}${part}\n`).join('')
        else out += `${prefix}${ctx.tty && hit && !opts.has('-v') ? line.replace(rule, (part) => (part ? red(part) : '')) : line}\n`
      }
    }
    return { out, err, code: err ? 2 : hits > 0 ? 0 : 1 }
  },
)

const wc = command({ about: 'считает строки, слова и байты', flags: { '-l': 'только строки', '-w': 'только слова', '-c': 'только байты' }, args: ['в каком файле'] }, (ctx, opts) => {
  const { list, err } = sources(ctx, opts.rest)
  const only = (['-l', '-w', '-c'] as const).filter((flag) => opts.has(flag))
  const counts = list.map(({ file, text }) => ({ file, numbers: [(text.match(/\n/g) ?? []).length, text.split(/\s+/).filter(Boolean).length, new TextEncoder().encode(text).length].filter((_, index) => only.length === 0 || only.includes((['-l', '-w', '-c'] as const)[index]!)) }))
  if (counts.length > 1) counts.push({ file: 'total', numbers: counts[0]!.numbers.map((_, index) => counts.reduce((sum, item) => sum + item.numbers[index]!, 0)) })
  const width = counts.length === 1 && only.length === 1 ? 0 : Math.max(counts[0]?.file ? 0 : 7, ...counts.flatMap(({ numbers }) => numbers.map((value) => String(value).length)))
  return { out: counts.map(({ file, numbers }) => `${numbers.map((value) => String(value).padStart(width)).join(' ')}${file && ` ${file}`}\n`).join(''), err, code: err ? 1 : 0 }
})

const sort = command({ about: 'сортирует строки', flags: { '-n': 'как числа, а не как слова', '-r': 'от большего к меньшему', '-u': 'без повторов', '-h': 'понимает 2K, 5M и 1G', '-k': 'по какой колонке', '-t': 'чем разделены колонки' }, takes: ['-k', '-t'], args: ['какой файл'] }, (ctx, opts) => {
  const { list, err } = sources(ctx, opts.rest)
  const column = Number(/^\d+/.exec(opts.get('-k') ?? '')?.[0] ?? 0)
  const key = (line: string) => (column ? (line.trim().split(opts.get('-t') ?? /\s+/)[column - 1] ?? '') : line)
  const size = (text: string) => {
    const [, number = '0', unit = ''] = /^\s*(-?[\d.]+)([KMGT]?)/.exec(text) ?? []
    return Number(number) * 1024 ** ' KMGT'.indexOf(unit || ' ')
  }
  const byNumber = opts.has('-n', '-h') || /n/.test(opts.get('-k') ?? '')
  const lines = list.flatMap(({ text }) => linesOf(text))
  lines.sort((a, b) => (opts.has('-h') ? size(key(a)) - size(key(b)) : byNumber ? (parseFloat(key(a)) || 0) - (parseFloat(key(b)) || 0) : 0) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
  if (opts.has('-r') || /r/.test(opts.get('-k') ?? '')) lines.reverse()
  return { out: joined(opts.has('-u') ? lines.filter((line, index) => line !== lines[index - 1]) : lines), err, code: err ? 2 : 0 }
})

const uniq = command({ about: 'убирает повторы, если они стоят подряд', flags: { '-c': 'сколько раз встретилась каждая', '-d': 'только повторы' }, args: ['какой файл'] }, (ctx, opts) => {
  const { list, err } = sources(ctx, opts.rest)
  const groups: { line: string; count: number }[] = []
  for (const line of list.flatMap(({ text }) => linesOf(text))) {
    const last = groups.at(-1)
    if (last?.line === line) last.count++
    else groups.push({ line, count: 1 })
  }
  return { out: joined(groups.filter(({ count }) => !opts.has('-d') || count > 1).map(({ line, count }) => (opts.has('-c') ? `${String(count).padStart(7)} ${line}` : line))), err, code: err ? 1 : 0 }
})

const cut = command({ about: 'вырезает нужную колонку', flags: { '-d': 'чем разделены колонки', '-f': 'какие колонки', '-c': 'какие буквы' }, takes: ['-d', '-f', '-c'], args: ['из какого файла'] }, (ctx, opts) => {
  const { list, err } = sources(ctx, opts.rest)
  const spec = opts.get('-f', '-c')
  if (!spec) return { err: 'cut: you must specify a list of bytes, characters, or fields\nTry \'cut --help\' for more information.\n', code: 1 }
  const wanted = spec.split(',').flatMap((part) => {
    const [from = '', to] = part.split('-')
    return to === undefined ? [Number(from)] : Array.from({ length: (Number(to) || 99) - (Number(from) || 1) + 1 }, (_, index) => (Number(from) || 1) + index)
  })
  const letters = opts.has('-c')
  const mark = opts.get('-d') ?? '\t'
  const out = list.flatMap(({ text }) => linesOf(text)).map((line) => {
    const columns = letters ? [...line] : line.split(mark)
    return !letters && columns.length === 1 ? line : wanted.flatMap((index) => (columns[index - 1] === undefined ? [] : [columns[index - 1]!])).join(letters ? '' : mark)
  })
  return { out: joined(out), err, code: err ? 1 : 0 }
})

const awk: Command = {
  manual: { about: 'достаёт нужные колонки из каждой строки', flags: { '-F': 'чем разделены колонки' }, takes: ['-F'], args: ['что делать со строкой: \'{print $1}\' — первая колонка', 'с каким файлом'] },
  run: (ctx) => {
    const opts = parseArgs(ctx, awk.manual)
    if (isResult(opts)) return opts
    const [program = '', ...files] = opts.rest
    // Умеем самое ходовое: необязательное условие и print.
    const match = /^\s*(?:\$(\d+|NF)\s*(==|!=|>=|<=|>|<|~)\s*("[^"]*"|\/[^/]*\/|[\d.]+)\s*|\/([^/]*)\/\s*)?(?:\{\s*print\s*([^}]*)\})?\s*$/.exec(program)
    if (!match || !program.trim()) return notHere('awk здесь умеет только { print $1, $2 } и простое условие перед ним')
    const [, column, sign, value = '', regex, printed] = match
    const { list, err } = sources(ctx, opts.rest.length > 1 ? files : [])
    const mark = opts.get('-F')
    const out = list.flatMap(({ text }) => linesOf(text)).flatMap((line) => {
      const cells = mark ? line.split(mark) : line.trim().split(/\s+/)
      const cell = (name: string) => (name === '0' ? line : name === 'NF' ? (cells.at(-1) ?? '') : (cells[Number(name) - 1] ?? ''))
      if (regex !== undefined && !new RegExp(regex).test(line)) return []
      if (column && sign) {
        const left = cell(column)
        const right = value.replace(/^["/]|["/]$/g, '')
        const numbers = !Number.isNaN(Number(left)) && !Number.isNaN(Number(right)) && left !== ''
        const [a, b] = numbers ? [Number(left), Number(right)] : [left, right]
        const ok = sign === '~' ? new RegExp(right).test(left) : sign === '==' ? a === b : sign === '!=' ? a !== b : sign === '>=' ? a >= b : sign === '<=' ? a <= b : sign === '>' ? a > b : a < b
        if (!ok) return []
      }
      if (printed === undefined || printed.trim() === '') return [line]
      return [
        printed
          .split(',')
          .map((part) => [...part.matchAll(/"([^"]*)"|\$(\d+|NF)|NF/g)].map(([whole, word, name]) => (word !== undefined ? word : whole === 'NF' ? String(cells.length) : cell(name!))).join(''))
          .join(' '),
      ]
    })
    return { out: joined(out), err, code: err ? 2 : 0 }
  },
}

const sed: Command = {
  manual: { about: 'меняет текст по образцу', flags: { '-i': 'прямо в файле, а не на экране', '-n': 'печатать только то, что просят', '-E': 'расширенный образец' }, args: ["правило: 's/старое/новое/'", 'в каком файле'] },
  run: (ctx) => {
    const opts = parseArgs(ctx, sed.manual)
    if (isResult(opts)) return opts
    const [rule = '', ...files] = opts.rest
    const range = /^(\d+)(?:,(\d+|\$))?p$/.exec(rule)
    const { list, err } = sources(ctx, files)
    if (range && opts.has('-n')) {
      const [, from = '1', to = from] = range
      return { out: joined(list.flatMap(({ text }) => linesOf(text)).slice(Number(from) - 1, to === '$' ? undefined : Number(to))), err }
    }
    // Несколько замен через «;» выполняются по очереди.
    const swaps: ((line: string) => string)[] = []
    for (const part of rule.split(/;\s*(?=s[^\w\s])/)) {
      const change = /^\s*s(.)(.*?)\1(.*?)\1([gi]*)\s*$/.exec(part)
      if (!change) return notHere("sed здесь умеет только замену 's/старое/новое/g' и печать строк: sed -n '10,20p'")
      const [, , from = '', to = '', flags = ''] = change
      try {
        const search = new RegExp(from, flags.includes('g') ? 'g' : '')
        swaps.push((line) => line.replace(search, to.replaceAll('$', '$$$$').replace(/\\(\d)/g, '$$$1')))
      } catch {
        return { err: `sed: -e expression #1, char ${rule.length}: Invalid regular expression\n`, code: 1 }
      }
    }
    const swap = (text: string) => linesOf(text).map((line) => swaps.reduce((now, one) => one(now), line))
    if (!opts.has('-i')) return { out: joined(list.flatMap(({ text }) => swap(text))), err, code: err ? 2 : 0 }
    let { m } = ctx
    let failed = err
    for (const { file, text } of list) {
      const next = writeFile(m, file, joined(swap(text)), ctx.user)
      if (isError(next)) failed += `sed: couldn't open file ${file}: ${FS_TEXT[next]}\n`
      else m = next
    }
    return { m, err: failed, code: failed ? 4 : 0 }
  },
}

/** Опустошить файл, не удаляя: программа, которая в него пишет, этого не заметит, а место вернётся сразу. */
const truncate = command({ about: 'обрезает файл до нужного размера', flags: { '-s': 'до какого размера; 0 — опустошить' }, takes: ['-s'], args: ['какой файл'] }, (ctx, opts) => {
  if (opts.get('-s') !== '0') return notHere('truncate здесь умеет только опустошать: truncate -s 0 файл')
  let { m } = ctx
  let err = ''
  for (const file of opts.rest) {
    const next = writeFile(m, file, '', ctx.user)
    if (isError(next)) err += `truncate: cannot open '${file}' for writing: ${FS_TEXT[next]}\n`
    else m = next
  }
  return { m, err, code: err ? 1 : 0 }
})

const tr: Command = {
  manual: { about: 'заменяет одни буквы другими', flags: { '-d': 'удалить эти буквы', '-s': 'сжать повторы в один знак' }, args: ['какие', 'на какие'] },
  run: (ctx) => {
    const opts = parseArgs(ctx, tr.manual)
    if (isResult(opts)) return opts
    const set = (text: string) => [...text.replaceAll('\\n', '\n').replaceAll('\\r', '\r').replaceAll('\\t', '\t').replace(/(.)-(.)/g, (_, a: string, b: string) => Array.from({ length: b.charCodeAt(0) - a.charCodeAt(0) + 1 }, (__, i) => String.fromCharCode(a.charCodeAt(0) + i)).join(''))]
    const from = set(opts.rest[0] ?? '')
    const to = set(opts.rest[1] ?? '')
    let out = ''
    for (const letter of ctx.stdin ?? '') {
      const at = from.indexOf(letter)
      if (at < 0) out += letter
      else if (opts.has('-d')) continue
      else if (opts.has('-s') && to.length === 0) out += out.endsWith(letter) ? '' : letter
      else out += to[Math.min(at, to.length - 1)] ?? letter
    }
    return { out }
  },
}

const echo: Command = {
  builtin: true,
  manual: { about: 'печатает то, что ему дали', flags: { '-n': 'без перехода на новую строку', '-e': 'понимать \\n и \\t' }, args: ['что напечатать'] },
  run: ({ args }) => {
    let words = args
    let line = true
    let codes = false
    while (/^-[ne]+$/.test(words[0] ?? '')) {
      if (words[0]!.includes('n')) line = false
      if (words[0]!.includes('e')) codes = true
      words = words.slice(1)
    }
    const text = words.join(' ')
    return { out: `${codes ? text.replaceAll('\\n', '\n').replaceAll('\\t', '\t') : text}${line ? '\n' : ''}` }
  },
}

const printf: Command = {
  builtin: true,
  manual: { about: 'печатает по образцу', args: ['образец', 'что подставить'] },
  run: ({ args: [format = '', ...values] }) => {
    const queue = [...values]
    const one = () => format.replace(/%[sd]/g, () => queue.shift() ?? '').replaceAll('\\n', '\n').replaceAll('\\t', '\t').replaceAll('\\r', '\r').replaceAll('%%', '%')
    let out = one()
    while (queue.length > 0 && /%[sd]/.test(format)) out += one()
    return { out }
  },
}

const tee = command({ about: 'и на экран, и в файл', flags: { '-a': 'дописать в конец, а не заменить' }, args: ['в какой файл'] }, (ctx, opts) => {
  let { m } = ctx
  let err = ''
  for (const path of opts.rest) {
    const next = writeFile(m, path, ctx.stdin ?? '', ctx.user, opts.has('-a'))
    if (isError(next)) err += `tee: ${path}: ${FS_TEXT[next]}\n`
    else m = next
  }
  return { m, out: ctx.stdin ?? '', err, code: err ? 1 : 0 }
})

const less = command({ about: 'листает длинный файл по страницам', flags: { '-N': 'с номерами строк', '-S': 'не переносить длинные строки' }, args: ['какой файл'] }, (ctx, { rest }) => {
  const { list, err } = sources(ctx, rest)
  const text = list.map((item) => item.text).join('')
  return { out: text && !text.endsWith('\n') ? `${text}\n` : text, err: err.replace(/^\w+: ([^:]+): /, '$1: '), code: err ? 1 : 0 }
})

const diff = command({ about: 'показывает, чем отличаются два файла', flags: { '-u': 'в виде правки: плюсы и минусы' }, args: ['было', 'стало'] }, (ctx, { rest }) => {
  if (rest.length < 2) return { err: `diff: missing operand after '${rest[0] ?? 'diff'}'\ndiff: Try 'diff --help' for more information.\n`, code: 2 }
  const { list, err } = sources(ctx, rest.slice(0, 2))
  if (err) return { err, code: 2 }
  const [a, b] = list.map(({ text }) => linesOf(text)) as [string[], string[]]
  if (a.join('\n') === b.join('\n')) return {}
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const from = Math.max(0, start - 3)
  const context = a.slice(from, start)
  const tail = a.slice(endA, endA + 3)
  const sizeA = endA - from + tail.length
  const sizeB = endB - from + tail.length
  return {
    out: `--- ${rest[0]}\n+++ ${rest[1]}\n@@ -${from + 1},${sizeA} +${from + 1},${sizeB} @@\n${[...context.map((line) => ` ${line}`), ...a.slice(start, endA).map((line) => `-${line}`), ...b.slice(start, endB).map((line) => `+${line}`), ...tail.map((line) => ` ${line}`)].join('\n')}\n`,
    code: 1,
  }
})

export const commands: Record<string, Command> = {
  echo,
  printf,
  grep,
  head: edge('head', { about: 'показывает начало файла', flags: { '-n': 'сколько строк' }, takes: ['-n'], args: ['какой файл'] }),
  tail: edge('tail', { about: 'показывает конец файла: там самое свежее', flags: { '-n': 'сколько строк', '-f': 'ждать новых строк', '-F': 'ждать новых строк, даже если файл сменится' }, takes: ['-n'], args: ['какой файл'] }),
  less,
  more: less,
  wc,
  sort,
  uniq,
  cut,
  awk,
  sed,
  truncate,
  tr,
  tee,
  diff,
}
