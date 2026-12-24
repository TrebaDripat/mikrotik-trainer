import { Fragment } from 'react'
import { ChevronRight } from 'lucide-react'
import { cx } from '@/shared/cx'

/** Дорога по меню WinBox. other - дорога в соседней версии: то, чего в ней нет, набрано жирнее. */
export function MenuPath({ path, other, className }: { path: string[]; other?: string[]; className?: string }) {
  return (
    <span className={cx('text-ink', className)}>
      {path.map((part, index) => (
        <Fragment key={`${index}-${part}`}>
          {index > 0 && (
            <>
              <ChevronRight aria-hidden className="mx-0.5 inline size-3.5 align-[-0.15em] text-ink-3" />
              <span className="sr-only"> &gt; </span>
            </>
          )}
          <span className={cx('whitespace-nowrap', other === undefined ? 'font-medium' : other.includes(part) ? 'text-ink-2' : 'font-semibold')}>{part}</span>
        </Fragment>
      ))}
    </span>
  )
}
