/**
 * Ветки знаками, как в git log --graph. Состояния и правила перенесены из graph.c, поэтому и линии те же.
 * Слияний больше чем из двух веток здесь не бывает, их разметка опущена.
 */
type State = 'padding' | 'skip' | 'commit' | 'merged' | 'collapsing'

export function drawing(parentsOf: (id: string) => string[]) {
  let commit = ''
  let parents: string[] = []
  let state: State = 'padding'
  let before: State = 'padding'
  let width = 0
  /** Колонка этого коммита и прошлого. */
  let [own, ownBefore] = [0, 0]
  /** 0 - первый родитель левее, линия уходит влево; 1 - прямо вниз. */
  let layout = 0
  let [added, addedBefore] = [0, 0]
  /** Чьи линии стоят в колонках до этой строки и после неё. */
  let columns: string[] = []
  let next: string[] = []
  /** Знакоместо - колонка, к которой линия стремится; -1 - пусто. */
  let mapping: number[] = []
  let mappingBefore: number[] = []

  const become = (now: State) => {
    before = state
    state = now
  }
  const straight = () => mapping.every((target, at) => target < 0 || target === at >> 1)
  const padded = (line: string) => line.padEnd(width)

  function insert(id: string, at: number) {
    let column = next.indexOf(id)
    if (column < 0) column = next.push(id) - 1
    let place = width
    if (parents.length > 1 && at > -1 && layout === -1) {
      const far = at - column
      const shift = far > 1 ? 2 * far - 3 : 1
      layout = far > 0 ? 0 : 1
      added = parents.length + layout - 2
      place = width + (layout - 1) * shift
      width += 2 * layout
    } else if (added > 0 && column === mapping[width - 2]) {
      place = width - 2
      added = -1
    } else width += 2
    mapping[place] = column
  }

  function update(id: string) {
    commit = id
    parents = parentsOf(id)
    ownBefore = own
    columns = next
    next = []
    mapping = new Array<number>(2 * (columns.length + parents.length)).fill(-1)
    width = 0
    addedBefore = added
    added = 0
    const list = columns.includes(id) ? columns : [...columns, id]
    for (const [at, line] of list.entries()) {
      if (line !== id) {
        insert(line, -1)
        continue
      }
      own = at
      layout = -1
      for (const parent of parents) insert(parent, at)
      if (parents.length === 0) width += 2
    }
    while (mapping.length > 1 && mapping.at(-1)! < 0) mapping.pop()
    state = state === 'padding' ? 'commit' : 'skip'
  }

  function commitLine(): string {
    let line = ''
    let seen = false
    for (const [at, id] of (columns.includes(commit) ? columns : [...columns, commit]).entries()) {
      if (id === commit) {
        seen = true
        line += '*'
      } else if (seen && added > 1) line += '\\'
      else if (seen && added === 1) line += before === 'merged' && addedBefore > 0 && ownBefore < at ? '\\' : '|'
      else line += before === 'collapsing' && mappingBefore[2 * at + 1] === at && mapping[2 * at]! < at ? '/' : '|'
      line += ' '
    }
    become(parents.length > 1 ? 'merged' : straight() ? 'padding' : 'collapsing')
    return line
  }

  function mergeLine(): string {
    let line = ''
    let seen = false
    let parentSeen = false
    for (const [at, id] of (columns.includes(commit) ? columns : [...columns, commit]).entries()) {
      if (id === commit) {
        seen = true
        let mark = layout
        parents.forEach((_, index) => {
          line += '/|\\'[mark]
          if (mark < 2) mark++
          else if (added > 0 || index < parents.length - 1) line += ' '
        })
        if (added === 0) line += ' '
      } else if (seen) line += added > 0 ? '\\ ' : '| '
      else {
        line += '|'
        if (layout !== 0 || at !== own - 1) line += parentSeen ? '_' : ' '
      }
      if (id === parents[0]) parentSeen = true
    }
    become(straight() ? 'padding' : 'collapsing')
    return line
  }

  function collapsingLine(): string {
    mappingBefore = mapping
    mapping = new Array<number>(mappingBefore.length).fill(-1)
    let edge = -1
    let edgeTarget = -1
    const across = (target: number, at: number, from: number) => {
      if (edge !== -1) return
      edge = from
      edgeTarget = target
      for (let j = target * 2 + 3; j < at - 2; j += 2) mapping[j] = target
    }
    for (const [at, target] of mappingBefore.entries()) {
      if (target < 0) continue
      if (target * 2 === at) mapping[at] = target
      else if (mapping[at - 1]! < 0) {
        mapping[at - 1] = target
        across(target, at, at)
      } else if (mapping[at - 1] !== target) {
        mapping[at - 2] = target
        across(target, at, at - 1)
      }
    }
    mappingBefore = [...mapping]
    if (mapping.at(-1)! < 0) mapping.pop()
    let line = ''
    let used = false
    for (const [at, target] of mapping.entries()) {
      if (target < 0) line += ' '
      else if (target * 2 === at) line += '|'
      else if (target === edgeTarget && at !== edge - 1) {
        if (at !== target * 2 + 3) mapping[at] = -1
        used = true
        line += '_'
      } else {
        if (used && at < edge) mapping[at] = -1
        line += '/'
      }
    }
    if (straight()) become('padding')
    return line
  }

  const straightLine = () => next.map(() => '| ').join('')

  /** Следующая строка рисунка; commit - на ней стоит звёздочка, и справа пишут подпись. */
  function line(): { text: string; commit: boolean } {
    const now = state
    if (now === 'skip') become('commit')
    const text = now === 'padding' ? straightLine() : now === 'skip' ? '...' : now === 'commit' ? commitLine() : now === 'merged' ? mergeLine() : collapsingLine()
    return { text: padded(text), commit: now === 'commit' }
  }

  return {
    update,
    line,
    done: () => state === 'padding',
    /** Пустая строка между записями: линии идут мимо. */
    gap(): string {
      if (state !== 'commit') return line().text
      before = 'padding'
      return padded(columns.map(() => '| ').join(''))
    },
  }
}
