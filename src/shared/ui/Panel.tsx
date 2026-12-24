import type { HTMLAttributes, ReactNode } from 'react'
import { MessageCircle } from 'lucide-react'
import { cx } from '@/shared/cx'

export function Panel({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return <section className={cx('rounded-xl border border-line bg-paper', className)} {...rest} />
}

/** Кусочек жёлтой маркировочной ленты: «ты здесь» или «нажми сюда». Для украшения не использовать. */
export function Tape({ className, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx('inline-flex items-center gap-1.5 rounded-sm bg-tape px-2 py-0.5 text-sm font-semibold text-ink', className)} {...rest} />
}

/** Блок «Простыми словами»: одна мысль бытовым языком, без терминов. */
export function PlainTalk({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section aria-label="Простыми словами" className={cx('rounded-xl bg-tape-soft px-5 py-4', className)}>
      <h3 className="flex items-center gap-2 text-[15px] font-semibold">
        <MessageCircle aria-hidden className="size-4" />
        Простыми словами
      </h3>
      <div className="mt-1.5 max-w-[68ch] space-y-2 text-[17px] leading-relaxed">{children}</div>
    </section>
  )
}
