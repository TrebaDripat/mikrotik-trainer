import type { InputHTMLAttributes, MouseEvent, ReactNode } from 'react'
import { cx } from '@/shared/cx'
import { setNegation } from '../../engine/actions'
import { Glyph } from '../icons'
import { FOCUS } from '../kit'

/** Мелкие кнопки рядом с полем не забирают у него фокус: пустое поле без фокуса закрывается. */
const keepFocus = (event: MouseEvent) => event.preventDefault()

const SMALL = cx('flex shrink-0 items-center justify-center border border-[#9a9a9a] bg-[#ebebeb] text-[#222] hover:border-[#3c7fb1] hover:bg-[#dcebf8]', FOCUS)

/** Поле вместе со своими кнопками. data-control: щелчок по ним не считается щелчком мимо раскрытого списка. */
export const Control = ({ children }: { children: ReactNode }) => (
  <div data-control className="flex min-w-0 items-center gap-0.5">
    {children}
  </div>
)

/** Стрелка справа: вниз - открыть поле, вверх - очистить и закрыть. */
export const ArrowButton = ({ target, up, label, onClick }: { target: string; up: boolean; label: string; onClick: () => void }) => (
  <button type="button" data-wb={target} aria-label={label} title={label} onMouseDown={keepFocus} onClick={onClick} className={cx(SMALL, 'h-5 w-[17px]')}>
    <Glyph name={up ? 'up' : 'down'} className="size-3" />
  </button>
)

/** Квадратик «!» перед значением: условие наоборот. */
export const NotBox = ({ target, on, label }: { target: string; on: boolean; label: string }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={on}
    aria-label={`${label}: всё, кроме этого`}
    title="Всё, кроме этого"
    data-wb={`${target}/not`}
    onMouseDown={keepFocus}
    onClick={() => setNegation(target, !on)}
    className={cx('flex size-[17px] shrink-0 items-center justify-center border border-[#8a8a8a] bg-white font-bold hover:border-[#3c7fb1]', FOCUS)}
  >
    {on && '!'}
  </button>
)

export const EyeButton = ({ target, shown, onClick }: { target: string; shown: boolean; onClick: () => void }) => (
  <button type="button" data-wb={`${target}/eye`} aria-pressed={shown} aria-label={shown ? 'Спрятать пароль' : 'Показать пароль'} title={shown ? 'Спрятать пароль' : 'Показать пароль'} onMouseDown={keepFocus} onClick={onClick} className={cx(SMALL, 'h-5 w-[22px]', shown && 'bg-[#cfd8e3]')}>
    <Glyph name="eye" className="size-3.5" />
  </button>
)

const TICK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 8.5 6.5 12 13 4' fill='none' stroke='%23000' stroke-width='2.4'/%3E%3C/svg%3E")`

/** Квадратная галочка Win32 вместо скруглённой браузерной. */
export const CheckBox = ({ checked, disabled, className, ...rest }: InputHTMLAttributes<HTMLInputElement>) => (
  <input
    type="checkbox"
    checked={checked}
    disabled={disabled}
    style={checked ? { backgroundImage: TICK } : undefined}
    className={cx('size-[14px] shrink-0 appearance-none border border-[#6f6f6f] bg-white bg-center bg-no-repeat hover:border-[#3c7fb1] disabled:border-[#b0b0b0] disabled:bg-[#e6e6e6]', FOCUS, className)}
    {...rest}
  />
)
