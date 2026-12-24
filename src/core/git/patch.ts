import { bold, cyan, green, red } from '@/shared/bench/ansi'
import { changesOf, linesOf, type Change } from './diff'
import { blobId, short } from './objects'
import { quoted } from './paths'
import type { Files } from './types'

/** Разница снимков словами git: полная (git diff), столбиком (--stat) и строкой «1 file changed». */
export interface FileChange {
  path: string
  /** Прежнее имя, если файл переименовали. */
  from?: string
  before: string | null
  after: string | null
}

/** На сколько процентов файлы похожи: какая доля лежит в одинаковых строках. */
export function similarity(a: string, b: string): number {
  if (a === b) return 100
  const counts = new Map<string, number>()
  for (const line of linesOf(a)) counts.set(line, (counts.get(line) ?? 0) + 1)
  let same = 0
  for (const line of linesOf(b)) {
    const left = counts.get(line) ?? 0
    if (left > 0) same += line.length
    counts.set(line, left - 1)
  }
  return Math.floor((same * 100) / Math.max(a.length, b.length, 1))
}

/** Чем второй снимок отличается от первого. Удалённый и похожий на него новый файл git считает переименованным. */
export function fileChanges(before: Files, after: Files, renames = true): FileChange[] {
  const changes = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((path) => before[path] !== after[path])
    .sort()
    .map((path): FileChange => ({ path, before: before[path] ?? null, after: after[path] ?? null }))
  if (!renames) return changes
  const gone = changes.filter((change) => change.after === null && change.before !== '')
  const pairs = changes
    .filter((change) => change.before === null)
    .flatMap((born) => gone.map((old) => ({ born, old, score: similarity(old.before!, born.after!) })))
    .filter(({ score }) => score >= 50)
    .sort((a, b) => b.score - a.score)
  const used = new Set<FileChange>()
  for (const { born, old } of pairs) {
    if (used.has(born) || used.has(old)) continue
    used.add(born).add(old)
    born.from = old.path
    born.before = old.before
  }
  return changes.filter((change) => !(change.after === null && used.has(change)))
}

/** Строка функции или раздела над правкой: её git пишет после второго @@. */
function heading(lines: string[], from: number): string {
  for (let at = from; at >= 0; at--) if (/^[A-Za-z_$]/.test(lines[at]!)) return ` ${lines[at]!.trimEnd().slice(0, 80)}`
  return ''
}

const CONTEXT = 3
/** Строка без перевода на конце бывает только последней, и git говорит об этом отдельно. */
const printed = (sign: string, line: string) => (line.endsWith('\n') ? `${sign}${line.slice(0, -1)}` : `${sign}${line}\n\\ No newline at end of file`)

/** Куски вокруг правок: «@@ -1,2 +1 @@» и строки со знаками. */
export function hunks(before: string, after: string, tty = false): string {
  const [a, b] = [linesOf(before), linesOf(after)]
  const groups: Change[][] = []
  for (const change of changesOf(a, b)) {
    const last = groups.at(-1)?.at(-1)
    if (last && change.at - last.at - last.cut <= 2 * CONTEXT) groups.at(-1)!.push(change)
    else groups.push([change])
  }
  const paint = (color: (text: string) => string, text: string) => (tty ? color(text) : text)
  const range = (start: number, count: number) => `${count === 0 ? start : start + 1}${count === 1 ? '' : `,${count}`}`
  return groups
    .map((group) => {
      const [first, last] = [group[0]!, group.at(-1)!]
      const start = Math.max(0, first.at - CONTEXT)
      const startB = Math.max(0, first.to - CONTEXT)
      const end = Math.min(a.length, last.at + last.cut + CONTEXT)
      const endB = Math.min(b.length, last.to + last.put + CONTEXT)
      const out = [`${paint(cyan, `@@ -${range(start, end - start)} +${range(startB, endB - startB)} @@`)}${heading(a, start - 1)}`]
      let at = start
      for (const { at: from, cut, to, put } of group) {
        out.push(...a.slice(at, from).map((line) => printed(' ', line)))
        out.push(...a.slice(from, from + cut).map((line) => paint(red, printed('-', line))), ...b.slice(to, to + put).map((line) => paint(green, printed('+', line))))
        at = from + cut
      }
      out.push(...a.slice(at, end).map((line) => printed(' ', line)))
      return out.map((line) => `${line}\n`).join('')
    })
    .join('')
}

/** Разница одного файла целиком, с шапкой. */
export function patchText({ path, from = path, before, after }: FileChange, tty = false): string {
  const name = (prefix: string, file: string) => quoted(`${prefix}/${file}`)
  const head = [`diff --git ${name('a', from)} ${name('b', path)}`]
  if (before === null) head.push('new file mode 100644')
  if (after === null) head.push('deleted file mode 100644')
  if (from !== path) head.push(`similarity index ${similarity(before ?? '', after ?? '')}%`, `rename from ${quoted(from)}`, `rename to ${quoted(path)}`)
  const id = (text: string | null) => (text === null ? '0000000' : short(blobId(text)))
  if (before !== after) head.push(`index ${id(before)}..${id(after)}${before !== null && after !== null ? ' 100644' : ''}`)
  const body = hunks(before ?? '', after ?? '', tty)
  if (body) head.push(`--- ${before === null ? '/dev/null' : name('a', from)}`, `+++ ${after === null ? '/dev/null' : name('b', path)}`)
  return `${head.map((line) => `${tty ? bold(line) : line}\n`).join('')}${body}`
}

export const patchesText = (changes: FileChange[], tty = false) => changes.map((change) => patchText(change, tty)).join('')

/** Отпечаток правки без номеров строк: по нему узнают коммит, который уже перенесли. */
export const patchKey = (before: Files, after: Files) => patchesText(fileChanges(before, after)).replace(/^(@@ .*|index .*)$/gm, '')

// ---------- столбики и итог ----------

const counts = ({ before, after }: FileChange) => changesOf(linesOf(before ?? ''), linesOf(after ?? '')).reduce(([plus, minus], { cut, put }) => [plus + put, minus + cut] as [number, number], [0, 0])

/** api/{old.py => new.py}: общие папки git выносит за скобки. */
function moveText(from: string, to: string): string {
  if (quoted(from) !== from || quoted(to) !== to) return `${quoted(from)} => ${quoted(to)}`
  let head = 0
  for (let at = 0; from[at] !== undefined && from[at] === to[at]; at++) if (from[at] === '/') head = at + 1
  let tail = 0
  for (let at = 1; at <= Math.min(from.length, to.length) - head + (head ? 1 : 0) && from.at(-at) === to.at(-at); at++) if (from.at(-at) === '/') tail = at
  const middle = (path: string) => path.slice(head, Math.max(head, path.length - tail))
  return head + tail > 0 ? `${from.slice(0, head)}{${middle(from)} => ${middle(to)}}${tail ? from.slice(-tail) : ''}` : `${from} => ${to}`
}
const shownName = ({ path, from }: FileChange) => (from ? moveText(from, path) : quoted(path))

/** Итоговая строка: « 1 file changed, 2 insertions(+)». */
export function countText(changes: FileChange[]): string {
  const [plus, minus] = changes.map(counts).reduce(([a, b], [c, d]) => [a + c, b + d] as [number, number], [0, 0])
  const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`
  return ` ${many(changes.length, 'file')} changed${plus > 0 || minus === 0 ? `, ${many(plus, 'insertion')}(+)` : ''}${minus > 0 || plus === 0 ? `, ${many(minus, 'deletion')}(-)` : ''}\n`
}

/** Какие файлы появились, пропали и сменили имя. */
export const newsText = (changes: FileChange[]) =>
  changes
    .map((change) => (change.from ? ` rename ${moveText(change.from, change.path)} (${similarity(change.before ?? '', change.after ?? '')}%)\n` : change.before === null ? ` create mode 100644 ${quoted(change.path)}\n` : change.after === null ? ` delete mode 100644 ${quoted(change.path)}\n` : ''))
    .join('')

/** Столбики --stat: файл, сколько строк тронуто и доля плюсов. */
export function statText(changes: FileChange[], tty = false): string {
  if (changes.length === 0) return ''
  const rows = changes.map((change) => ({ name: shownName(change), lines: counts(change) }))
  const names = Math.max(...rows.map(({ name }) => name.length))
  const most = Math.max(...rows.map(({ lines: [plus, minus] }) => plus + minus))
  const digits = String(most).length
  // Экран 80 знаков: длинные столбики git сжимает, но не до нуля.
  const width = Math.min(most, Math.max(6, 80 - names - digits - 6))
  const scale = (count: number) => (count === 0 ? 0 : most <= width ? count : 1 + Math.floor((count * (width - 1)) / most))
  return (
    rows
      .map(({ name, lines: [plus, minus] }) => {
        const total = scale(plus + minus)
        const less = plus < minus ? scale(plus) : total - scale(minus)
        const [ups, downs] = [less, total - less]
        const bars = `${tty && ups ? green('+'.repeat(ups)) : '+'.repeat(ups)}${tty && downs ? red('-'.repeat(downs)) : '-'.repeat(downs)}`
        return ` ${name.padEnd(names)} | ${String(plus + minus).padStart(digits)}${bars ? ` ${bars}` : ''}\n`
      })
      .join('') + countText(changes)
  )
}
