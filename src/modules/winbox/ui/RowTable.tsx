import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { cx } from '@/shared/cx'
import { useApp } from '@/store'
import { clickTarget, dragRow, openRow } from '../engine/actions'
import type { ColumnDef, Row } from '../engine/types'
import { Glyph, Icon } from './icons'
import { FOCUS, tells } from './kit'
import { COLUMNS_HINT } from './texts'
import { useRowDrag } from './useRowDrag'

const HEAD = 'sticky top-0 z-[1] h-5 truncate border-r border-b border-r-[#c9c9c9] border-b-[#a8a8a8] bg-[#f4f4f4] px-1 text-left font-normal'
const CELL = 'h-5 truncate border-r border-b border-dotted border-[#c4c4c4] px-1'
const FLAGS_WIDTH = 44

interface RowTableProps {
  /** win:firewall/nat */
  base: string
  label: string
  columns: ColumnDef[]
  rows: Row[]
  selected: string | null
  reorder: boolean
  /** Подсказка тренера в пустом списке. */
  empty?: string
}

export function RowTable({ base, label, columns, rows, selected, reorder, empty }: RowTableProps) {
  const table = useRef<HTMLTableElement>(null)
  /** Строка, на которую надо перевести фокус после перерисовки. */
  const focusNext = useRef<string | null>(null)
  const ids = rows.map((row) => row.id)
  const address = (id: string) => `${base}/row:${id}`
  const { goal, start } = useRowDrag(ids, (id, before) => dragRow(address(id), before))
  // Значок WinBox рисует в первой осмысленной колонке, номер правила стоит без него.
  const iconColumn = columns.find((column) => column.label !== '#')?.id
  const reachable = selected !== null && ids.includes(selected) ? selected : ids[0]

  useLayoutEffect(() => {
    if (focusNext.current === null) return
    const wanted = focusNext.current
    focusNext.current = null
    const row = [...(table.current?.querySelectorAll<HTMLElement>('tr[data-row]') ?? [])].find((item) => item.dataset.row === wanted)
    row?.focus()
  })

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>('tr[data-row]')?.dataset.row
    const at = ids.indexOf(id ?? '')
    if (id === undefined || at < 0) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      return event.key === 'Enter' ? openRow(address(id)) : clickTarget(address(id))
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    const neighbour = ids[at + step]
    if (!step) return
    event.preventDefault()
    if (neighbour === undefined || (event.altKey && !reorder)) return
    focusNext.current = event.altKey ? id : neighbour
    if (event.altKey) dragRow(address(id), step < 0 ? neighbour : (ids[at + 2] ?? null))
    else clickTarget(address(neighbour))
  }

  return (
    <div className="mx-1 min-h-0 flex-1 overflow-auto border border-[#8a8a8a] bg-white">
      <table
        ref={table}
        // Строки выделяют и ходят по ним стрелками: по смыслу это grid.
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
        role="grid"
        aria-label={label}
        onKeyDown={onKeyDown}
        style={{ minWidth: columns.reduce((sum, column) => sum + column.width, FLAGS_WIDTH) }}
        className={cx('w-full table-fixed border-separate border-spacing-0 select-none', goal && 'cursor-grabbing')}
      >
        <colgroup>
          <col style={{ width: FLAGS_WIDTH }} />
          {columns.map((column) => (
            <col key={column.id} style={{ width: column.width }} />
          ))}
          <col />
        </colgroup>
        <thead>
          <tr>
            <th className={HEAD} scope="col">
              <span className="sr-only">Flags</span>
            </th>
            {columns.map((column) => (
              <th key={column.id} scope="col" title={column.label} className={cx(HEAD, column.align === 'right' && 'text-right')}>
                {column.label}
              </th>
            ))}
            <th className={cx(HEAD, 'border-r-0 p-0')} aria-label="Show Columns">
              <button type="button" aria-label="Show Columns" onClick={() => useApp.getState().setMessage({ kind: 'info', text: COLUMNS_HINT })} className={cx('ml-auto flex h-[19px] w-4 items-center justify-center hover:bg-[#dcebf8]', FOCUS)} {...tells({ kind: 'button', label: 'Show Columns', hint: COLUMNS_HINT })}>
                <Glyph name="down" className="size-3" />
              </button>
            </th>
          </tr>
        </thead>
        {rows.map((row, index) => {
          const chosen = row.id === selected
          const tone = cx(chosen && 'bg-wb-select', row.invalid ? 'text-[#c80000]' : row.disabled && (chosen ? 'text-[#565656]' : 'text-[#7d7d7d]'), goal?.id === row.id && 'opacity-50')
          const select = () => clickTarget(address(row.id))
          const events = { onClick: select, onDoubleClick: () => openRow(address(row.id)), onPointerDown: reorder ? (event: PointerEvent<HTMLElement>) => start(event, row.id) : undefined }
          return (
            <tbody
              key={row.id}
              data-record={row.id}
              className={cx(goal?.before === row.id && '[&>tr:first-child>td]:shadow-[inset_0_2px_0_#2b2bd0]', goal && goal.before === null && index === rows.length - 1 && '[&>tr:last-child>td]:shadow-[inset_0_-2px_0_#2b2bd0]')}
            >
              {row.comment && (
                <tr className={tone} {...events}>
                  <td colSpan={columns.length + 2} className={CELL}>
                    ;;; {row.comment}
                  </td>
                </tr>
              )}
              <tr data-wb={address(row.id)} data-row={row.id} tabIndex={row.id === reachable ? 0 : -1} aria-selected={chosen} className={cx(tone, 'scroll-mt-5', FOCUS)} {...events}>
                <td className={CELL}>{row.flags}</td>
                {columns.map((column) => (
                  <td key={column.id} title={row.cells[column.id] || undefined} className={cx(CELL, column.align === 'right' && 'text-right')}>
                    {row.icon && column.id === iconColumn ? (
                      <span className="flex items-center gap-1">
                        <Icon name={row.icon} className="size-3.5" />
                        <span className="truncate">{row.cells[column.id]}</span>
                      </span>
                    ) : (
                      row.cells[column.id]
                    )}
                  </td>
                ))}
                <td aria-hidden="true" className={cx(CELL, 'border-r-0')} />
              </tr>
            </tbody>
          )
        })}
      </table>
      {rows.length === 0 && empty && <p className="max-w-[62ch] p-3 font-sans text-[14px] leading-[1.45] text-ink-2 italic">{empty}</p>}
    </div>
  )
}
