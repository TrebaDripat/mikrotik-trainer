import { useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cx } from '@/shared/cx'
import { setField, setNegation } from '../../engine/actions'
import type { ChecksField, Draft, FieldDef, SelectField, TextField } from '../../engine/types'
import { useCtx } from '../context'
import { Glyph } from '../icons'
import { CLOSED, DiffMark, FOCUS, SUNKEN, tells } from '../kit'
import { MultiBox } from './MultiBox'
import { ArrowButton, CheckBox, Control, EyeButton, NotBox } from './parts'
import { SelectBox } from './SelectBox'

interface FieldProps {
  /** dlg:nat-rule или wiz:dhcp-setup */
  host: string
  field: FieldDef
  draft: Draft
  itemId?: string | null
  /** Динамическую запись менять нельзя: все поля только для чтения. */
  locked?: boolean
}

/** Что нужно любому редактируемому полю. */
interface BoxProps<F> {
  id: string
  target: string
  field: F
  draft: Draft
  readOnly: boolean
}

const isNegated = (draft: Draft, key: string) => ((draft.not as string[] | undefined) ?? []).includes(key)

/** Стрелка вверх у необязательного поля: значение и «!» убираются вместе. */
function clearField(target: string, empty: string | string[], negated: boolean) {
  if (negated) setNegation(target, false)
  setField(target, empty)
}

/** Одна строка диалога: подпись справа по краю с двоеточием и само поле. Кладётся в сетку из двух колонок. */
export function Field({ host, field, draft, itemId = null, locked = false }: FieldProps) {
  const ctx = useCtx()
  const id = useId()
  if (field.kind === 'divider') return <hr className="col-span-2 my-1 border-t border-[#b3b3b3]" />

  const target = `${host}/field:${field.key}`
  const diff = 'diff' in field ? field.diff : undefined
  const info = tells({ kind: 'field', label: field.label, hint: field.hint, diff })
  const mark = diff && <DiffMark dot className="ml-1 inline-block align-middle" />

  if (field.kind === 'info') {
    return (
      <div className="contents" {...info}>
        <Label text={field.label} mark={mark} />
        <output data-wb={target} aria-label={field.label} className="min-h-5 min-w-0 border border-[#c2c2c2] px-1 leading-[18px] break-words whitespace-pre-line text-[#3d3d3d]">
          {field.value(draft, ctx, itemId)}
        </output>
      </div>
    )
  }
  if (field.kind === 'closed') {
    return (
      <div className="contents" {...info}>
        <Label text={field.label} mark={mark} />
        <button type="button" data-wb={target} aria-label={field.label} onClick={info.onFocus} className={cx('flex h-5 min-w-0 items-center justify-end pr-0.5 text-[#6b6b6b]', CLOSED, FOCUS)}>
          <Glyph name="down" className="size-3" />
        </button>
      </div>
    )
  }

  const readOnly = locked || (typeof field.readOnly === 'function' ? field.readOnly(draft, ctx) : (field.readOnly ?? false))
  if (field.kind === 'check') {
    return (
      <div className="contents" {...info}>
        <span />
        <label className={cx('flex h-5 w-fit items-center gap-1.5', readOnly && 'text-[#6b6b6b]')}>
          <CheckBox data-wb={target} checked={draft[field.key] === true} disabled={readOnly} onChange={(event) => setField(target, event.target.checked)} />
          {field.label}
          {mark}
        </label>
      </div>
    )
  }
  const box = { id, target, draft, readOnly }
  return (
    <div className="contents" {...info}>
      <Label text={field.label} mark={mark} htmlFor={field.kind === 'text' || field.kind === 'select' ? id : undefined} grey={readOnly} />
      {field.kind === 'text' && <TextBox field={field} {...box} />}
      {field.kind === 'select' && <SelectRow field={field} {...box} />}
      {field.kind === 'checks' && <ChecksRow field={field} {...box} />}
      {field.kind === 'multi' && <MultiBox target={target} label={field.label} value={(draft[field.key] as string[] | undefined) ?? []} options={field.options?.(ctx, draft)} readOnly={readOnly} />}
    </div>
  )
}

function Label({ text, mark, htmlFor, grey }: { text: string; mark: ReactNode; htmlFor?: string; grey?: boolean }) {
  const className = cx('self-start text-right leading-5 whitespace-nowrap', grey && 'text-[#6b6b6b]')
  const content = (
    <>
      {text}
      {mark}:
    </>
  )
  return htmlFor ? (
    <label htmlFor={htmlFor} className={className}>
      {content}
    </label>
  ) : (
    <span className={className}>{content}</span>
  )
}

function TextBox({ id, target, field, draft, readOnly }: BoxProps<TextField>) {
  const input = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [shown, setShown] = useState(false)
  const value = String(draft[field.key] ?? '')
  const negated = isNegated(draft, field.key)
  // Открыто, пока в поле пишут или пока в нём что-то есть.
  const closed = field.optional === true && value === '' && !focused
  return (
    <Control>
      {field.negate && !closed && !readOnly && <NotBox target={target} on={negated} label={field.label} />}
      <input
        ref={input}
        id={id}
        type="text"
        data-wb={target}
        aria-label={field.label}
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        autoComplete="off"
        // Не type=password: иначе браузер предлагает сохранить учебный пароль.
        style={field.secret && !shown ? ({ WebkitTextSecurity: 'disc' } as CSSProperties) : undefined}
        onFocus={() => setFocused(!readOnly)}
        onBlur={() => setFocused(false)}
        onChange={(event) => setField(target, event.target.value)}
        className={cx('h-5 min-w-0 flex-1 px-1', closed || readOnly ? CLOSED : SUNKEN, readOnly && 'text-[#6b6b6b]', FOCUS)}
      />
      {field.suffix && <span className="shrink-0">{field.suffix}</span>}
      {field.secret && <EyeButton target={target} shown={shown} onClick={() => setShown(!shown)} />}
      {field.optional && !readOnly && (
        <ArrowButton
          target={`${target}/arrow`}
          up={!closed}
          label={closed ? 'Открыть поле' : 'Очистить и закрыть поле'}
          onClick={() => {
            if (closed) return input.current?.focus()
            if (value !== '' || negated) clearField(target, '', negated)
            input.current?.blur()
          }}
        />
      )}
    </Control>
  )
}

function SelectRow({ id, target, field, draft, readOnly }: BoxProps<SelectField>) {
  const ctx = useCtx()
  const [open, setOpen] = useState(false)
  const value = String(draft[field.key] ?? '')
  const negated = isNegated(draft, field.key)
  const closed = field.optional === true && value === '' && !open
  return (
    <Control>
      {field.negate && !closed && !readOnly && <NotBox target={target} on={negated} label={field.label} />}
      <SelectBox id={id} target={target} label={field.label} value={value} options={field.options(ctx, draft)} open={open} onOpen={setOpen} onPick={(next) => setField(target, next)} closed={closed} readOnly={readOnly} />
      {field.optional && !readOnly && (
        <ArrowButton
          target={`${target}/arrow`}
          up={!closed}
          label={closed ? 'Открыть поле' : 'Очистить и закрыть поле'}
          onClick={() => {
            if (closed) return setOpen(true)
            if (value !== '' || negated) clearField(target, '', negated)
            setOpen(false)
          }}
        />
      )}
    </Control>
  )
}

function ChecksRow({ target, field, draft, readOnly }: BoxProps<ChecksField>) {
  const [opened, setOpened] = useState(false)
  const value = (draft[field.key] as string[] | undefined) ?? []
  const negated = isNegated(draft, field.key)
  const closed = field.optional === true && value.length === 0 && !opened
  /** Колонка не уже самой длинной подписи: тогда галочки сами встают в две-три колонки. */
  const column = `calc(${Math.max(...field.options.map((option) => option.label.length))}ch + 20px)`
  // Порядок как в списке вариантов, а не в каком ставили галочки.
  const toggle = (option: string, on: boolean) => setField(target, field.options.map((item) => item.value).filter((item) => (item === option ? on : value.includes(item))))
  return (
    <div data-control className="flex min-w-0 items-start gap-0.5">
      {field.negate && !closed && !readOnly && <NotBox target={target} on={negated} label={field.label} />}
      <div data-wb={target} role="group" aria-label={field.label} style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${column}, 1fr))` }} className={cx('grid min-w-0 flex-1 gap-x-2 border px-1', closed || readOnly ? 'border-[#c2c2c2] bg-[#e6e6e6] text-[#6b6b6b]' : 'border-transparent')}>
        {field.options.map((option) => (
          <label key={option.value} className="flex h-5 items-center gap-1.5 whitespace-nowrap">
            <CheckBox data-wb={`${target}/opt:${option.value}`} checked={value.includes(option.value)} disabled={readOnly} onChange={(event) => toggle(option.value, event.target.checked)} />
            {option.label}
          </label>
        ))}
      </div>
      {field.optional && !readOnly && (
        <ArrowButton
          target={`${target}/arrow`}
          up={!closed}
          label={closed ? 'Открыть поле' : 'Снять все галочки и закрыть поле'}
          onClick={() => {
            if (!closed && (value.length > 0 || negated)) clearField(target, [], negated)
            setOpened(closed)
          }}
        />
      )}
    </div>
  )
}
