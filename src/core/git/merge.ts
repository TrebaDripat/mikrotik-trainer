import { changesOf, linesOf, type Change } from './diff'
import { similarity } from './patch'
import type { Clash, Files } from './types'

/** Трёхстороннее слияние: было общее, у нас стало так, у них иначе. */

/** Как подписать стороны спора: HEAD и имя второй ветки. */
export interface Names {
  ours: string
  theirs: string
}

/** taken - эти строки поменяла только одна сторона, спора о них нет. */
type Part = { same: string[]; taken?: true } | { ours: string[]; theirs: string[] }

/** Сложить правки двух сторон. Спор там, где они задели одно место или соседние строки. */
function parts(base: string[], ours: string[], theirs: string[]): Part[] {
  const mine = changesOf(base, ours)
  const other = changesOf(base, theirs)
  const found: Part[] = []
  /** Сколько общих строк уже разобрали и как сдвинуты стороны. */
  let at = 0
  let [shiftMine, shiftOther] = [0, 0]
  const past = (change: Change) => change.at + change.cut
  while (mine.length > 0 || other.length > 0) {
    const start = Math.min(mine[0]?.at ?? Infinity, other[0]?.at ?? Infinity)
    let end = start
    const took: [Change[], Change[]] = [[], []]
    // Правка, которая начинается там, где кончилась соседняя, тоже попадает в этот спор.
    for (let grew = true; grew; ) {
      grew = false
      for (const [side, queue] of [mine, other].entries()) {
        while (queue[0] && queue[0].at <= end) {
          end = Math.max(end, past(queue[0]))
          took[side]!.push(queue.shift()!)
          grew = true
        }
      }
    }
    found.push({ same: base.slice(at, start) })
    const grown = (list: Change[]) => list.reduce((sum, { cut, put }) => sum + put - cut, 0)
    const left = ours.slice(start + shiftMine, end + shiftMine + grown(took[0]))
    const right = theirs.slice(start + shiftOther, end + shiftOther + grown(took[1]))
    shiftMine += grown(took[0])
    shiftOther += grown(took[1])
    if (took[1].length === 0) found.push({ same: left, taken: true })
    else if (took[0].length === 0) found.push({ same: right, taken: true })
    else found.push(...refine(left, right))
    at = end
  }
  found.push({ same: base.slice(at) })
  return found
}

/** Строки, которые у обеих сторон совпали, из спора вынимаем. */
function refine(ours: string[], theirs: string[]): Part[] {
  if (ours.length === 0 || theirs.length === 0) return ours.length === theirs.length ? [] : [{ ours, theirs }]
  const found: Part[] = []
  let at = 0
  for (const { at: start, cut, to, put } of changesOf(ours, theirs)) {
    found.push({ same: ours.slice(at, start) }, { ours: ours.slice(start, start + cut), theirs: theirs.slice(to, to + put) })
    at = start + cut
  }
  return [...found, { same: ours.slice(at) }]
}

/** Соседние куски без спора склеить, а два спора, между которыми не больше трёх строк, показать одним: так их проще читать. */
function join(list: Part[]): Part[] {
  const flat: Part[] = []
  for (const part of list) {
    const last = flat.at(-1)
    if ('same' in part && last && 'same' in last) {
      last.same = [...last.same, ...part.same]
      if (part.taken) last.taken = true
    } else if (!('same' in part) || part.same.length > 0) flat.push({ ...part })
  }
  for (let i = 0; i + 2 < flat.length; ) {
    const [one, gap, two] = [flat[i]!, flat[i + 1]!, flat[i + 2]!]
    if ('ours' in one && 'same' in gap && 'ours' in two && !gap.taken && gap.same.length <= 3) flat.splice(i, 3, { ours: [...one.ours, ...gap.same, ...two.ours], theirs: [...one.theirs, ...gap.same, ...two.theirs] })
    else i++
  }
  return flat
}

const closed = (lines: string[]) => lines.map((line) => (line.endsWith('\n') ? line : `${line}\n`))

export function mergeText(base: string, ours: string, theirs: string, names: Names): { text: string; clash: boolean } {
  const found = join(parts(linesOf(base), linesOf(ours), linesOf(theirs)))
  const text = found.map((part) => ('same' in part ? part.same.join('') : [`<<<<<<< ${names.ours}\n`, ...closed(part.ours), '=======\n', ...closed(part.theirs), `>>>>>>> ${names.theirs}\n`].join('')))
  return { text: text.join(''), clash: found.some((part) => 'ours' in part) }
}

export interface TreeMerge {
  /** Все файлы после слияния; в спорных стоят метки. */
  files: Files
  clashes: Record<string, Clash>
  /** Что git печатает по дороге: «Auto-merging app.py». */
  log: string
}

/** Что одна сторона переименовала, пока другая правила файл под старым именем. */
function renamed(base: Files, side: Files, other: Files): [string, string][] {
  const born = Object.keys(side).filter((path) => base[path] === undefined && other[path] === undefined)
  return Object.keys(base).flatMap((from): [string, string][] => {
    if (side[from] !== undefined || other[from] === undefined) return []
    const score = (to: string) => similarity(base[from]!, side[to]!)
    const to = born.filter((path) => score(path) >= 50).sort((a, b) => score(b) - score(a))[0]
    if (!to) return []
    born.splice(born.indexOf(to), 1)
    return [[from, to]]
  })
}

function move(files: Files, pairs: [string, string][]): Files {
  const names = new Map(pairs)
  return Object.fromEntries(Object.entries(files).map(([path, text]) => [names.get(path) ?? path, text]))
}

export function mergeTrees(base: Files, ours: Files, theirs: Files, names: Names): TreeMerge {
  const byUs = renamed(base, ours, theirs)
  const byThem = renamed(base, theirs, ours)
  // Правка едет за файлом: у всех трёх сторон он теперь под новым именем.
  const [was, mine, other] = [move(base, [...byUs, ...byThem]), move(ours, byThem), move(theirs, byUs)]
  const files: Files = {}
  const clashes: Record<string, Clash> = {}
  let log = ''
  for (const path of [...new Set([was, mine, other].flatMap(Object.keys))].sort()) {
    const [old, left, right] = [was[path], mine[path], other[path]]
    if (left === right || old === right || old === left) {
      const clean = old === left ? right : left
      if (clean !== undefined) files[path] = clean
      continue
    }
    if (left !== undefined && right !== undefined) {
      const { text, clash } = mergeText(old ?? '', left, right, names)
      files[path] = text
      log += `Auto-merging ${path}\n`
      if (!clash) continue
      log += `CONFLICT (${old === undefined ? 'add/add' : 'content'}): Merge conflict in ${path}\n`
    } else {
      const [deleted, modified] = left === undefined ? [names.ours, names.theirs] : [names.theirs, names.ours]
      files[path] = (left ?? right)!
      log += `CONFLICT (modify/delete): ${path} deleted in ${deleted} and modified in ${modified}.  Version ${modified} of ${path} left in tree.\n`
    }
    clashes[path] = { base: old ?? null, ours: left ?? null, theirs: right ?? null }
  }
  return { files, clashes, log }
}
