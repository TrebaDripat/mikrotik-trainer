/** Построчное сравнение. Правки встают туда же, куда их ставит git: сдвиг и выбор места перенесены из его xdiff. */

/** Строка хранится вместе с переводом: последняя без него - уже другая строка, и git это показывает. */
export const linesOf = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+$/g) ?? []

/** Одна правка: с какой строки и сколько убрали, на какое место и сколько вставили. Счёт с нуля. */
export interface Change {
  at: number
  cut: number
  to: number
  put: number
}

/** Какие строки не вошли в самую длинную общую часть: в первом тексте удалены, во втором добавлены. */
function marks(a: string[], b: string[]): [boolean[], boolean[]] {
  const gone = a.map(() => false)
  const fresh = b.map(() => false)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let [endA, endB] = [a.length, b.length]
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const [rows, cols] = [endA - start, endB - start]
  const best = Array.from({ length: rows + 1 }, () => new Uint16Array(cols + 1))
  for (let i = rows - 1; i >= 0; i--) for (let j = cols - 1; j >= 0; j--) best[i]![j] = a[start + i] === b[start + j] ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!)
  let [i, j] = [0, 0]
  while (i < rows || j < cols) {
    if (i < rows && j < cols && a[start + i] === b[start + j]) {
      i++
      j++
    } else if (i < rows && (j >= cols || best[i + 1]![j]! >= best[i]![j + 1]!)) gone[start + i++] = true
    else fresh[start + j++] = true
  }
  return [gone, fresh]
}

/** Кусок правленых строк [start, end). Пустой стоит между двумя целыми строками, где ничего не меняли. */
interface Group {
  start: number
  end: number
}

/** Ходит по кускам одного текста и сдвигает их на строку, если соседняя строка такая же. */
function walker(lines: string[], marked: boolean[]) {
  const group: Group = { start: 0, end: 0 }
  while (marked[group.end]) group.end++
  return {
    group,
    next() {
      if (group.end === lines.length) return false
      group.start = group.end + 1
      group.end = group.start
      while (marked[group.end]) group.end++
      return true
    },
    previous() {
      group.end = group.start - 1
      group.start = group.end
      while (marked[group.start - 1]) group.start--
    },
    down() {
      if (group.end >= lines.length || lines[group.start] !== lines[group.end]) return false
      marked[group.start++] = false
      marked[group.end++] = true
      while (marked[group.end]) group.end++
      return true
    },
    up() {
      if (group.start === 0 || lines[group.start - 1] !== lines[group.end - 1]) return false
      marked[--group.start] = true
      marked[--group.end] = false
      while (marked[group.start - 1]) group.start--
      return true
    },
  }
}

/** Отступ строки; -1 - пустая. */
function indentOf(line: string): number {
  let indent = 0
  for (const char of line) {
    if (char === ' ') indent++
    else if (char === '\t') indent += 8 - (indent % 8)
    else if (/\S/.test(char)) return Math.min(indent, 200)
  }
  return -1
}

/** Насколько некрасиво резать текст перед этой строкой: меньше отступ и ближе пустая строка - лучше. */
function badness(lines: string[], split: number): { indent: number; penalty: number } {
  const look = (step: number, from: number) => {
    let blank = 0
    for (let at = from; at >= 0 && at < lines.length; at += step) {
      const indent = indentOf(lines[at]!)
      if (indent !== -1) return { blank, indent }
      if (++blank === 20) return { blank, indent: 0 }
    }
    return { blank, indent: -1 }
  }
  const here = split < lines.length ? indentOf(lines[split]!) : -1
  const before = look(-1, split - 1)
  const after = look(1, split + 1)
  let penalty = 0
  if (before.indent === -1 && before.blank === 0) penalty += 1
  if (split >= lines.length) penalty += 21
  const blankAfter = here === -1 ? 1 + after.blank : 0
  const blanks = before.blank + blankAfter
  penalty += -30 * blanks + 6 * blankAfter
  const indent = here !== -1 ? here : after.indent
  if (indent !== -1 && before.indent !== -1) {
    if (indent > before.indent) penalty += blanks ? 10 : -4
    else if (indent < before.indent) penalty += after.indent !== -1 && after.indent > indent ? (blanks ? 17 : 24) : blanks ? 17 : 23
  }
  return { indent, penalty }
}

/** Куски, которые можно подвинуть, поставить рядом с правкой другого текста или по границе блока. */
function slide(lines: string[], marked: boolean[], otherLines: string[], otherMarked: boolean[]): void {
  const mine = walker(lines, marked)
  const other = walker(otherLines, otherMarked)
  const { group } = mine
  do {
    if (group.end === group.start) continue
    let size: number
    let highest: number
    let matched: boolean
    do {
      size = group.end - group.start
      while (mine.up()) other.previous()
      highest = group.end
      matched = other.group.end > other.group.start
      while (mine.down()) {
        other.next()
        if (other.group.end > other.group.start) matched = true
      }
    } while (size !== group.end - group.start)
    if (group.end === highest) continue
    if (matched) {
      while (other.group.end === other.group.start) {
        mine.up()
        other.previous()
      }
      continue
    }
    let best = { at: -1, indent: 0, penalty: 0 }
    for (let at = Math.max(highest, group.end - size - 1, group.end - 100); at <= group.end; at++) {
      const [bottom, top] = [badness(lines, at), badness(lines, at - size)]
      const score = { at, indent: bottom.indent + top.indent, penalty: bottom.penalty + top.penalty }
      if (best.at === -1 || 60 * Math.sign(score.indent - best.indent) + score.penalty - best.penalty <= 0) best = score
    }
    while (group.end > best.at) {
      mine.up()
      other.previous()
    }
  } while (mine.next() && other.next())
}

export function changesOf(a: string[], b: string[]): Change[] {
  const [gone, fresh] = marks(a, b)
  slide(a, gone, b, fresh)
  slide(b, fresh, a, gone)
  const changes: Change[] = []
  for (let i = 0, j = 0; i < a.length || j < b.length; i++, j++) {
    const [at, to] = [i, j]
    while (gone[i]) i++
    while (fresh[j]) j++
    if (i > at || j > to) changes.push({ at, cut: i - at, to, put: j - to })
  }
  return changes
}
