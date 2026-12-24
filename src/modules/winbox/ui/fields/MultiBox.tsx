import { useState } from 'react'
import { cx } from '@/shared/cx'
import { setField } from '../../engine/actions'
import type { Option } from '../../engine/types'
import { Glyph } from '../icons'
import { CLOSED, FOCUS, SUNKEN } from '../kit'
import { ArrowButton, Control } from './parts'
import { SelectBox } from './SelectBox'

const same = (a: string[], b: string[]) => a.length === b.length && a.every((item, i) => item === b[i])

interface MultiBoxProps {
  target: string
  label: string
  value: string[]
  /** Без вариантов это обычные текстовые строки. */
  options?: Option[]
  readOnly?: boolean
}

/** Поле с несколькими значениями: по строке на каждое, стрелка вниз добавляет строку, стрелка вверх убирает. */
export function MultiBox({ target, label, value, options, readOnly }: MultiBoxProps) {
  // Пустая, ещё не заполненная строка живёт только здесь: в черновик уходят одни значения.
  // Если черновик поменяли снаружи (кнопка «Показать»), верим ему.
  const [local, setLocal] = useState(value)
  const [openAt, setOpenAt] = useState<number | null>(null)
  const rows = same(local.filter(Boolean), value) ? local : value

  const change = (next: string[]) => {
    setLocal(next)
    const filled = next.filter(Boolean)
    if (!same(filled, value)) setField(target, filled)
  }
  const add = () => {
    const blank = rows.indexOf('')
    if (blank < 0) setLocal([...rows, ''])
    setOpenAt(blank < 0 ? rows.length : blank)
  }

  if (rows.length === 0) {
    return (
      <div data-wb={target} role="group" aria-label={label}>
        <button type="button" data-wb={readOnly ? undefined : `${target}/more`} aria-label={`${label}: добавить строку`} aria-disabled={readOnly || undefined} onClick={() => !readOnly && add()} className={cx('flex h-5 w-full items-center justify-end pr-0.5', CLOSED, FOCUS)}>
          {!readOnly && <Glyph name="down" className="size-3" />}
        </button>
      </div>
    )
  }
  return (
    <div data-wb={target} role="group" aria-label={label} className="flex flex-col gap-0.5">
      {rows.map((row, n) => {
        const item = `${target}/item:${n}`
        const set = (text: string) => change(rows.map((old, i) => (i === n ? text : old)))
        return (
          <Control key={n}>
            {options ? (
              <SelectBox target={item} label={`${label} ${n + 1}`} value={row} options={options} open={openAt === n} onOpen={(open) => setOpenAt(open ? n : null)} onPick={set} readOnly={readOnly} />
            ) : (
              <input
                type="text"
                data-wb={item}
                aria-label={`${label} ${n + 1}`}
                value={row}
                readOnly={readOnly}
                spellCheck={false}
                autoComplete="off"
                // Строку только что добавили стрелкой: сразу можно печатать.
                autoFocus={openAt === n}
                onChange={(event) => set(event.target.value)}
                className={cx('h-5 min-w-0 flex-1 px-1', readOnly ? CLOSED : SUNKEN, FOCUS)}
              />
            )}
            {!readOnly && (
              <ArrowButton
                target={`${target}/less:${n}`}
                up
                label="Убрать строку"
                onClick={() => {
                  setOpenAt(null)
                  change(rows.filter((_, i) => i !== n))
                }}
              />
            )}
            {!readOnly && n === rows.length - 1 && <ArrowButton target={`${target}/more`} up={false} label="Добавить строку" onClick={add} />}
          </Control>
        )
      })}
    </div>
  )
}
