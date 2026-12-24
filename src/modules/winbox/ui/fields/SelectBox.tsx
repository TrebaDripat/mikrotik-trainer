import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { cx } from '@/shared/cx'
import type { Option } from '../../engine/types'
import { Glyph } from '../icons'
import { CLOSED, FOCUS, SUNKEN } from '../kit'
import { Popup } from '../Popup'

interface SelectBoxProps {
  id?: string
  /** Адрес поля; у вариантов к нему добавляется /opt:<value>. */
  target: string
  label: string
  value: string
  options: Option[]
  open: boolean
  onOpen: (open: boolean) => void
  onPick: (value: string) => void
  /** Необязательное поле, которое ещё не открыли. */
  closed?: boolean
  readOnly?: boolean
}

/** Удалённый интерфейс WinBox показывает словом unknown, остальные значения - как есть. */
const nameOf = (value: string, options: Option[]) => options.find((option) => option.value === value)?.label ?? (value.includes(':') ? 'unknown' : value)

/** Выпадающий список WinBox: поле-кнопка и свой список поверх окон. */
export function SelectBox({ id, target, label, value, options, open, onOpen, onPick, closed, readOnly }: SelectBoxProps) {
  const listId = useId()
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const list = useRef<HTMLDivElement>(null)
  /** Вариант, на который ушли стрелками; null - стоим на текущем значении. */
  const [moved, setMoved] = useState<number | null>(null)
  const at = moved ?? Math.max(0, options.findIndex((option) => option.value === value))

  useLayoutEffect(() => {
    if (open) list.current?.children[at]?.scrollIntoView({ block: 'nearest' })
  }, [open, at])

  const show = (next: boolean) => {
    setMoved(null)
    onOpen(next)
  }
  const pick = (next: string) => {
    show(false)
    onPick(next)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (readOnly) return
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (step) {
      event.preventDefault()
      if (open) setMoved(Math.max(0, Math.min(options.length - 1, at + step)))
      else show(true)
    } else if (open && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      const option = options[at]
      if (option) pick(option.value)
    } else if (open && event.key === 'Tab') show(false)
  }

  const grey = readOnly || closed
  return (
    <>
      <button
        ref={setAnchor}
        id={id}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${at}` : undefined}
        aria-disabled={readOnly || undefined}
        data-wb={target}
        onClick={() => !readOnly && show(!open)}
        onKeyDown={onKeyDown}
        className={cx('flex h-5 min-w-0 flex-1 items-center text-left', grey ? CLOSED : SUNKEN, readOnly && 'cursor-default text-[#6b6b6b]', FOCUS)}
      >
        <span className="min-w-0 flex-1 truncate px-1">{nameOf(value, options)}</span>
        {!grey && (
          <span className="flex h-full w-[17px] shrink-0 items-center justify-center border-l border-[#a8a8a8] bg-[#ebebeb]">
            <Glyph name="drop" className="size-3" />
          </span>
        )}
      </button>
      {open && anchor && (
        <Popup role="presentation" anchor={anchor} onClose={() => show(false)}>
          <div ref={list} id={listId} role="listbox" aria-label={label}>
            {options.map((option, index) => (
              <button
                key={option.value}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={option.value === value}
                data-wb={`${target}/opt:${option.value}`}
                onClick={() => pick(option.value)}
                className={cx('block h-[19px] w-full cursor-default truncate px-1.5 text-left leading-[19px]', index === at ? 'bg-wb-select' : 'hover:bg-[#dcebf8]')}
              >
                {option.label || ' '}
              </button>
            ))}
            {options.length === 0 && <p className="px-2 py-1 font-sans text-[13px] text-ink-2 italic">Пока не из чего выбирать</p>}
          </div>
        </Popup>
      )}
    </>
  )
}
