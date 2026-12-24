import type { ButtonHTMLAttributes } from 'react'
import { cx } from '@/shared/cx'

type Look = 'primary' | 'secondary' | 'ghost'

const LOOK: Record<Look, string> = {
  primary: 'bg-ink text-white hover:bg-ink-2 active:bg-ink disabled:bg-steel',
  secondary: 'border border-line bg-paper text-ink hover:border-ink-3 hover:bg-sunken active:bg-ground disabled:text-ink-3',
  ghost: 'text-ink-2 hover:bg-ink/8 hover:text-ink active:bg-ink/12 disabled:text-steel',
}

type Size = 'sm' | 'md'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: Look
  size?: Size
}

const BASE = 'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150'
const WITH_TEXT: Record<Size, string> = { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4 text-[15px]' }
const SQUARE: Record<Size, string> = { sm: 'size-8', md: 'size-10' }

export function Button({ look = 'secondary', size = 'md', className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={cx(BASE, WITH_TEXT[size], LOOK[look], className)} {...rest} />
}

/** Кнопка из одного значка: подпись обязательна, её видят подсказка и программы чтения с экрана. */
export function IconButton({ label, look = 'secondary', size = 'md', className, type = 'button', ...rest }: Omit<ButtonProps, 'aria-label' | 'title'> & { label: string }) {
  return <button type={type} aria-label={label} title={label} className={cx(BASE, SQUARE[size], LOOK[look], className)} {...rest} />
}
