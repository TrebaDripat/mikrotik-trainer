import type { ButtonHTMLAttributes } from 'react'
import { cx } from '@/shared/cx'

type Look = 'primary' | 'secondary' | 'ghost'

const LOOK: Record<Look, string> = {
  primary: 'bg-ink text-white hover:bg-ink-2 active:bg-ink disabled:bg-steel',
  secondary: 'border border-line bg-paper text-ink hover:border-ink-3 hover:bg-sunken active:bg-ground disabled:text-ink-3',
  ghost: 'text-ink-2 hover:bg-ink/8 hover:text-ink active:bg-ink/12 disabled:text-steel',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: Look
  size?: 'sm' | 'md'
}

export function Button({ look = 'secondary', size = 'md', className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150',
        size === 'sm' ? 'h-8 px-3 text-sm' : 'h-10 px-4 text-[15px]',
        LOOK[look],
        className,
      )}
      {...rest}
    />
  )
}

/** Кнопка из одного значка: подпись обязательна, её видят подсказка и программы чтения с экрана. */
export function IconButton({ label, className, size = 'md', ...rest }: Omit<ButtonProps, 'aria-label' | 'title'> & { label: string }) {
  return <Button aria-label={label} title={label} size={size} className={cx(size === 'sm' ? 'w-8 px-0' : 'w-10 px-0', className)} {...rest} />
}
