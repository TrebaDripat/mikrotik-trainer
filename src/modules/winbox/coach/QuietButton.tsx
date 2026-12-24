import type { ReactNode } from 'react'

/** Второстепенное действие рядом с главной кнопкой. Уже обычной кнопки, чтобы в узкой колонке не уезжать на вторую строку. */
export function QuietButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="h-10 rounded-lg px-2 text-sm font-medium text-ink-2 transition-colors duration-150 hover:bg-ink/8 hover:text-ink">
      {children}
    </button>
  )
}
