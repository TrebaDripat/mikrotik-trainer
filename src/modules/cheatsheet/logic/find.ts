import { MOVE_GROUPS, MOVES } from '../data/moves'
import { WINBOX_ROWS } from '../data/winbox4'
import type { MoveGroup, MoveRow, Place, WinboxRow } from '../data/types'
import type { Filter } from '../store'
import { matchesQuery } from './search'

const placeText = (place: Place) => [...place.path, place.detail].join(' ')

const moveText = (row: MoveRow, group: MoveGroup) =>
  [group.title, group.words, row.task, row.note, row.words, ...('both' in row ? [placeText(row.both)] : [placeText(row.v6), placeText(row.v7)])].join(' ')

const winboxText = (row: WinboxRow) => ['WinBox 3 WinBox 4', row.task, row.v3, row.v4, row.words].join(' ')

export interface Found {
  groups: { group: MoveGroup; rows: MoveRow[] }[]
  winbox: WinboxRow[]
  total: number
}

/** Строки обеих таблиц, которые подходят и под запрос, и под выбранную группу. */
export function findRows(query: string, filter: Filter): Found {
  const groups = MOVE_GROUPS.filter((group) => filter === 'all' || filter === group.id)
    .map((group) => ({ group, rows: MOVES.filter((row) => row.group === group.id && matchesQuery(moveText(row, group), query)) }))
    .filter(({ rows }) => rows.length > 0)
  const winbox = filter === 'all' || filter === 'winbox' ? WINBOX_ROWS.filter((row) => matchesQuery(winboxText(row), query)) : []
  return { groups, winbox, total: groups.reduce((sum, { rows }) => sum + rows.length, winbox.length) }
}
