import { X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { LEAD, LIMIT, PER_SECOND, type Frame, type Plan, type Visit } from './logic'

/** Одна клетка - один покупатель: 10 на 10 в единицах рисунка, столбик - одна секунда. */
const S = 10
const square = (x: number, y: number) => `M${x + 1} ${y + 1}h8v8h-8z`
const cross = (x: number, y: number) => `M${x + 3} ${y + 3}l4 4m0 -4l-4 4`

/** Все покупатели по секундам. У каждого способа выкатки получается свой узнаваемый рисунок. */
export function Strip({ frames, second, small = false }: { frames: Frame[]; second: number; small?: boolean }) {
  const columns = Math.max(LIMIT + 1, frames.length)
  const draw = (test: (visit: Visit) => boolean, shape: (x: number, y: number) => string) =>
    frames
      .slice(0, second + 1)
      .flatMap((frame) => frame.visits.map((visit, at) => (test(visit) ? shape(frame.second * S, at * S) : '')))
      .join('')
  const failed = (visit: Visit) => !visit.ok
  return (
    <svg aria-hidden viewBox={`0 0 ${columns * S} ${PER_SECOND * S}`} className={cx('block w-full', !small && 'rounded-sm')}>
      <rect width={columns * S} height={PER_SECOND * S} className="fill-sunken" />
      <path d={draw((visit) => visit.ok && visit.version === 'old', square)} className="fill-lan/25" />
      <path d={draw((visit) => visit.ok && visit.version === 'new', square)} className="fill-lan" />
      <path d={draw(failed, square)} className="fill-bad" />
      {!small && <path d={draw(failed, cross)} className="stroke-white" strokeWidth={1.6} strokeLinecap="round" />}
    </svg>
  )
}

/** Полоса с подписями: где нажали кнопки и что значат цвета. */
export function Timeline({ frames, second, plan }: { frames: Frame[]; second: number; plan: Plan }) {
  const columns = Math.max(LIMIT + 1, frames.length)
  const marks = [
    { at: LEAD, text: 'выкатить' },
    { at: plan.allAt, text: 'пустить всех' },
    { at: plan.backAt, text: 'откатить' },
  ].filter((mark): mark is { at: number; text: string } => mark.at !== undefined && mark.at <= second)
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[14px]">
        <h3 className="font-semibold">
          Каждый покупатель <span className="font-normal text-ink-2">— клетка, столбик — секунда</span>
        </h3>
        <ul className="flex flex-wrap gap-x-4 text-ink-2">
          {[
            ['bg-lan/25', 'старая версия'],
            ['bg-lan', 'новая'],
            ['bg-bad', 'ошибка'],
          ].map(([color, text]) => (
            <li key={text} className="flex items-center gap-1.5">
              <span aria-hidden className={cx('grid size-3 place-items-center rounded-[2px] text-white', color)}>
                {color === 'bg-bad' && <X className="size-2.5" strokeWidth={4} />}
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-1.5">
        <Strip frames={frames} second={second} />
        <p className="relative h-5 text-[13px] leading-5 text-ink-2">
          {marks.map(({ at, text }) => {
            const place = ((at + 0.5) / columns) * 100
            return (
              <span key={text} className={cx('absolute top-0 whitespace-nowrap', place > 80 ? '-translate-x-full pr-1' : 'pl-1', 'border-ink-2', place > 80 ? 'border-r-2' : 'border-l-2')} style={{ left: `${place}%` }}>
                {text}
              </span>
            )
          })}
        </p>
      </div>
    </div>
  )
}
