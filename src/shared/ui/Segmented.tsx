import { useId, type ReactNode } from 'react'
import { cx } from '@/shared/cx'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
}

/** Переключатель «одно из нескольких»: внутри обычные radio, поэтому работают стрелки клавиатуры. */
export function Segmented<T extends string>({ label, options, value, onChange, className }: { label: string; options: SegmentedOption<T>[]; value: T; onChange: (value: T) => void; className?: string }) {
  const name = useId()
  return (
    <fieldset className={cx('inline-flex flex-wrap gap-1 rounded-xl bg-ink/8 p-1', className)}>
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className={cx(
            'flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-3 text-[15px] font-medium transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink',
            option.value === value ? 'bg-paper text-ink shadow-sm' : 'text-ink-2 hover:text-ink',
          )}
        >
          <input type="radio" className="sr-only" name={name} value={option.value} checked={option.value === value} onChange={() => onChange(option.value)} />
          {option.label}
        </label>
      ))}
    </fieldset>
  )
}
