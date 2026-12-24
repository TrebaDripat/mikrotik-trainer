import { bold, cyan, green, red } from '@/shared/bench/ansi'
import { changesOf, linesOf } from './diff'
import { blobId, short } from './objects'
import { quoted } from './paths'

/**
 * Разница сразу с двумя сторонами: git diff во время конфликта и git show у слияния.
 * Два столбца знаков: первый против нашей версии, второй против чужой. Правила показа перенесены из combine-diff.c.
 */
interface Row {
  /** Строки нет у нашей стороны, у чужой. */
  fresh: [boolean, boolean]
  /** Что пропало перед этой строкой и у кого это было. */
  lost: { text: string; from: [boolean, boolean] }[]
  shown: boolean
  /** Строка только для обзора: пропавшее перед ней не печатаем. */
  quiet: boolean
  /** Номер строки у каждой стороны. */
  at: [number, number]
}

const CONTEXT = 3

function rowsOf(sides: [string, string], result: string[]): Row[] {
  const rows = Array.from({ length: result.length + 1 }, (): Row => ({ fresh: [false, false], lost: [], shown: false, quiet: false, at: [1, 1] }))
  for (const side of [0, 1] as const) {
    const parent = linesOf(sides[side])
    for (const { at, cut, to, put } of changesOf(parent, result)) {
      for (let line = to; line < to + put; line++) rows[line]!.fresh[side] = true
      const gone = parent.slice(at, at + cut)
      const { lost } = rows[to]!
      // Одна и та же строка могла пропасть у обеих сторон: тогда она одна, с двумя минусами.
      const joined: Row['lost'] = []
      let next = 0
      for (const change of [...changesOf(lost.map(({ text }) => text), gone), { at: lost.length, cut: 0, to: gone.length, put: 0 }]) {
        for (; next < change.at; next++) joined.push({ text: lost[next]!.text, from: [true, true] })
        joined.push(...lost.slice(change.at, change.at + change.cut), ...gone.slice(change.to, change.to + change.put).map((text) => ({ text, from: [side === 0, side === 1] as [boolean, boolean] })))
        next = change.at + change.cut
      }
      rows[to]!.lost = joined
    }
    let number = 1
    for (const [index, row] of rows.entries()) {
      row.at[side] = number
      number += row.lost.filter(({ from }) => from[side]).length + (index < result.length && !row.fresh[side] ? 1 : 0)
    }
  }
  return rows
}

/** Показать стоит только место, где итог не взят целиком у одной из сторон. */
function choose(rows: Row[]): boolean {
  const last = rows.length
  const touched = ({ fresh, lost }: Row) => fresh[0] || fresh[1] || lost.length > 0
  const isNew = ({ fresh }: Row) => fresh[0] || fresh[1]
  for (const row of rows) row.shown = touched(row)
  const tail = (start: number, end: number) => (start + 1 <= end && !isNew(rows[end - 1]!) ? end - 1 : end)
  const find = (from: number, shown: boolean) => {
    let at = from
    while (at < last && rows[at]!.shown !== shown) at++
    return at
  }
  for (let start = find(0, true); start < last; ) {
    let end = start + 1
    for (; end < last; end++) {
      if (rows[end]!.shown) continue
      let ahead = Math.min(tail(start, end) + CONTEXT, last) - 1
      while (ahead >= end && !rows[ahead]!.shown) ahead--
      if (ahead < end) break
      end = ahead
    }
    const kinds = new Set(rows.slice(start, end).flatMap(({ fresh, lost }) => [fresh, ...lost.map(({ from }) => from)]).filter(([a, b]) => a || b).map(([a, b]) => `${a}${b}`))
    if (kinds.size === 1 && !kinds.has('truetrue')) for (const row of rows.slice(start, end)) row.shown = false
    start = find(end, true)
  }

  let at = find(0, true)
  if (at >= last) return false
  while (at < last) {
    for (let line = Math.max(0, at - CONTEXT); line < at; line++) {
      if (!rows[line]!.shown) rows[line]!.quiet = true
      rows[line]!.shown = true
    }
    let end = find(at, false)
    if (end >= last) break
    let next = find(end, true)
    end = tail(at, end)
    while (next < end + CONTEXT && next < last) {
      for (; end < next; end++) rows[end]!.shown = true
      at = next
      end = find(at, false)
      if (end >= last) return true
      next = find(end, true)
      end = tail(at, end)
    }
    for (let line = end; line < Math.min(end + CONTEXT, last); line++) rows[line]!.shown = true
    at = next
  }
  return true
}

const signs = ([ours, theirs]: [boolean, boolean], sign: string) => `${ours ? sign : ' '}${theirs ? sign : ' '}`

/** working - итог лежит в папке, а не в коммите: у него ещё нет имени. Ничего спорного - пустая строка. */
export function combinedPatch(path: string, ours: string, theirs: string, result: string, { working = false, tty = false } = {}): string {
  const lines = linesOf(result)
  const rows = rowsOf([ours, theirs], lines)
  if (!choose(rows) && !working) return ''
  const paint = (color: (text: string) => string, text: string) => `${tty ? color(text) : text}\n`
  const id = (text: string) => short(blobId(text))
  const out = [`diff --cc ${quoted(path)}`, `index ${id(ours)},${id(theirs)}..${working ? '0000000' : id(result)}`, `--- ${quoted(`a/${path}`)}`, `+++ ${quoted(`b/${path}`)}`].map((line) => paint(bold, line))
  let heading = ''
  for (let at = 0; at < rows.length; ) {
    if (!rows[at]!.shown) {
      if (/^[A-Za-z_$]/.test(lines[at] ?? '')) heading = lines[at]!.trimEnd().slice(0, 40)
      at++
      continue
    }
    let end = at
    while (end < rows.length && rows[end]!.shown) end++
    const range = ([0, 1] as const).map((side) => `-${rows[at]!.at[side]},${(rows[end] ?? numbersAfter(rows, lines.length)).at[side] - rows[at]!.at[side]}`)
    out.push(paint(cyan, `@@@ ${range.join(' ')} +${at + 1},${Math.min(end, lines.length) - at} @@@${heading ? ` ${heading}` : ''}`))
    for (; at < end; at++) {
      const { fresh, lost, quiet } = rows[at]!
      if (!quiet) out.push(...lost.map(({ text, from }) => paint(red, `${signs(from, '-')}${text.replace(/\n$/, '')}`)))
      if (at < lines.length) out.push(fresh[0] || fresh[1] ? paint(green, `${signs(fresh, '+')}${lines[at]!.replace(/\n$/, '')}`) : `  ${lines[at]!.replace(/\n$/, '')}\n`)
    }
  }
  return out.join('')
}

/** Какой номер был бы у строки за последней. */
function numbersAfter(rows: Row[], count: number): Pick<Row, 'at'> {
  const { at, lost } = rows[count]!
  return { at: [at[0] + lost.filter(({ from }) => from[0]).length, at[1] + lost.filter(({ from }) => from[1]).length] }
}
