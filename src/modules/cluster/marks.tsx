import { cx } from '@/shared/cx'
import type { Tone } from './look'

/** Цвет версии один и тот же везде: у пода, в «Хочу» и в «Есть». Незнакомый тег остаётся белым. */
const VERSION: Record<string, string> = {
  '1.4.1': 'bg-ink/12 text-ink-2',
  '1.4.2': 'bg-lan-soft text-lan',
  '1.5.0': 'bg-guest-soft text-guest',
  '1.5.1': 'bg-office-soft text-office',
  '1.5.2': 'bg-wan-soft text-wan',
}

export const VersionChip = ({ tag, count }: { tag: string; count?: number }) => (
  <span className="inline-flex shrink-0 items-baseline gap-1 text-[13px] leading-[18px]">
    <span className={cx('max-w-28 truncate rounded px-1.5 font-mono font-semibold', VERSION[tag] ?? 'bg-paper text-ink ring-1 ring-ink-3 ring-inset')}>{tag}</span>
    {count !== undefined && <span className="tabular-nums">×{count}</span>}
  </span>
)

const LAMP: Record<Tone, string> = { ok: 'bg-ok', bad: 'bg-bad', wait: 'border-2 border-ink-3 bg-paper' }

/** Лампочка на поде и сервере. Смысл всегда продублирован словом рядом. */
export const Lamp = ({ tone }: { tone: Tone }) => <span aria-hidden className={cx('size-2.5 shrink-0 rounded-full transition-colors duration-200', LAMP[tone])} />

/** Что получил покупатель. null - ответа не дождался. */
export const AnswerChip = ({ status, className }: { status: number | null; className?: string }) => (
  <span className={cx('inline-block rounded px-1.5 font-mono text-[13px] leading-5 font-semibold whitespace-nowrap text-white', status === 200 ? 'bg-ok' : 'bg-bad', className)}>{status ?? 'нет ответа'}</span>
)
