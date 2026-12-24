import { useId } from 'react'
import { CircleAlert, PhoneCall } from 'lucide-react'
import { cx } from '@/shared/cx'
import { boundBelow, type Point, type View } from '../engine'
import { tick } from '../scale'
import type { Signal } from '../types'

/** Отметка времени, общая для всех графиков. */
export interface Mark {
  kind: 'start' | 'alert' | 'deed'
  t: number
  /** Номер сделанного. */
  number?: number
}

const COLOR: Record<string, string> = { web: 'text-office', api: 'text-lan', db: 'text-guest' }
/** Цвет службы тот же, что во всём направлении. У worker и cache своего нет, их различает подпись. */
export const serviceColor = (service: string) => COLOR[service] ?? 'text-ink-2'

/** Номера, которые встали бы друг на друга, сливаются в один флажок: 1–3. */
function flags(marks: Mark[], x: (t: number) => number, gap: number) {
  const groups: { at: number[]; numbers: number[] }[] = []
  for (const { t, number } of marks) {
    if (number === undefined) continue
    const last = groups.at(-1)
    if (last && x(t) - last.at.at(-1)! < gap) {
      last.at.push(x(t))
      last.numbers.push(number)
    } else groups.push({ at: [x(t)], numbers: [number] })
  }
  return groups.map(({ at, numbers }) => ({ x: (at[0]! + at.at(-1)!) / 2, text: numbers.length > 1 ? `${numbers[0]}–${numbers.at(-1)}` : `${numbers[0]}` }))
}

export interface PlotProps {
  signal: Signal
  points: Point[]
  /** Числа у оси Y, последнее - потолок. */
  axis: number[]
  view: View
  /** Подписи под осью времени. */
  times: { t: number; text: string }[]
  marks: Mark[]
  /** Минута под указателем и показание в ней. */
  cursor: Point | null
  onPoint: (t: number | null) => void
  big?: boolean
}

/**
 * Один график. Линии рисует SVG в координатах 0–100 и тянется вместе с колонкой, подписи и отметки - обычный текст поверх:
 * так он не сплющивается. Внутри только span: маленький график целиком лежит в кнопке.
 */
export function Plot({ signal, points, axis, view, times, marks, cursor, onPoint, big = false }: PlotProps) {
  const clip = useId()
  const [first, last] = [points[0]!, points.at(-1)!]
  const top = axis.at(-1)!
  const x = (t: number) => ((t - view.from) / (view.to - view.from)) * 100
  const y = (v: number) => 100 - (Math.min(v, top) / top) * 100
  const line = points.map(({ t, v }, index) => `${index ? 'L' : 'M'}${x(t).toFixed(2)} ${y(v).toFixed(2)}`).join('')
  /** Закрасить между линией и уровнем. */
  const fill = (level: number) => `${line}L${x(last.t)} ${level}L${x(first.t)} ${level}Z`
  const limit = signal.limit === undefined ? null : y(signal.limit)
  // Граница важнее круглых чисел: соседние подписи уступают ей место.
  const labels = (big ? axis : [0, top]).filter((value) => limit === null || Math.abs(y(value) - limit) > (big ? 9 : 22))
  const move = (box: DOMRect, pointer: number) => onPoint(Math.min(last.t, Math.max(view.from, Math.round(view.from + ((pointer - box.left) / box.width) * (view.to - view.from)))))
  const place = (at: Point) => ({ left: `${x(at.t)}%`, top: `${y(at.v)}%` })

  return (
    <span
      className={cx('relative mb-5 block', big ? 'ml-14 h-48 touch-pan-y' : 'ml-11 h-[72px]')}
      // Пальцем по маленьким графикам прокручивают страницу, а минуту выбирают на раскрытом или полосой сверху.
      onPointerMove={(event) => (big || event.pointerType === 'mouse') && move(event.currentTarget.getBoundingClientRect(), event.clientX)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && onPoint(null)}
    >
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        {(big ? axis : [0, top]).map((value) => (
          <line key={value} x1="0" x2="100" y1={y(value)} y2={y(value)} className={value === 0 ? 'stroke-steel' : 'stroke-line'} strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        {limit !== null && <line x1="0" x2="100" y1={limit} y2={limit} className="stroke-ink-2" strokeWidth="1.5" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
      </svg>
      {marks.map(({ kind, t, number }) => (
        <span key={`${kind} ${number}`} aria-hidden className={cx('absolute inset-y-0 w-px -translate-x-1/2', kind === 'start' ? 'bg-bad' : 'bg-ink-2')} style={{ left: `${x(t)}%` }} />
      ))}

      {/* Новые минуты открываются слева направо, как их дорисовал бы настоящий график. */}
      <span className="absolute inset-0 transition-[clip-path] duration-500 ease-linear motion-reduce:transition-none" style={{ clipPath: `inset(-8px ${100 - x(last.t)}% -8px -8px)` }}>
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className={cx('absolute inset-0 size-full overflow-visible', serviceColor(signal.of))}>
          <path d={fill(100)} fill="currentColor" fillOpacity="0.1" />
          {limit !== null && (
            <>
              <clipPath id={clip}>{boundBelow(signal) ? <rect x="0" y={limit} width="100" height={100 - limit} /> : <rect x="0" y="0" width="100" height={limit} />}</clipPath>
              <path d={fill(limit)} clipPath={`url(#${clip})`} className="fill-bad" fillOpacity="0.28" />
            </>
          )}
          <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
      </span>
      {marks.map(({ kind, t }) => {
        if (kind === 'deed') return null
        const Icon = kind === 'alert' ? PhoneCall : CircleAlert
        return (
          <span key={kind} aria-hidden className={cx('absolute bottom-0.5 grid size-5 -translate-x-1/2 place-items-center rounded-full bg-paper ring-1 ring-line', kind === 'start' && 'text-bad')} style={{ left: `${x(t)}%` }}>
            <Icon className="size-3" strokeWidth={2.5} />
          </span>
        )
      })}
      {flags(marks, x, big ? 4 : 9).map((flag) => (
        <span key={flag.text} aria-hidden className="absolute top-0 grid h-5 min-w-5 -translate-1/2 place-items-center rounded-full bg-ink px-1 text-[13px] leading-none font-semibold text-white tabular-nums ring-2 ring-paper" style={{ left: `${flag.x}%` }}>
          {flag.text}
        </span>
      ))}

      <span aria-hidden className={cx('absolute size-2.5 -translate-1/2 rounded-full bg-current ring-2 ring-paper transition-[left,top] duration-500 ease-linear motion-reduce:transition-none', serviceColor(signal.of))} style={place(last)} />

      {cursor && (
        <span aria-hidden>
          <span className="absolute -inset-y-1 w-px -translate-x-1/2 bg-ink" style={{ left: `${x(cursor.t)}%` }} />
          <span className="absolute size-2.5 -translate-1/2 rounded-full bg-ink ring-2 ring-paper" style={place(cursor)} />
        </span>
      )}

      <span aria-hidden className="text-[13px] leading-none text-ink-2 tabular-nums">
        {labels.map((value) => (
          <span key={value} className="absolute right-full mr-2 -translate-y-1/2 whitespace-nowrap" style={{ top: `${y(value)}%` }}>
            {value === 0 ? 0 : tick(signal.id, value)}
          </span>
        ))}
        {limit !== null && (
          <span className="absolute right-full mr-2 -translate-y-1/2 font-semibold whitespace-nowrap text-ink" style={{ top: `${limit}%` }}>
            {tick(signal.id, signal.limit!)}
          </span>
        )}
        {times.map(({ t, text }, index) => (
          <span key={t} className={cx('absolute top-full mt-1.5 -translate-x-1/2', index % 2 === 1 && !big && '@max-[230px]/chart:hidden')} style={{ left: `${x(t)}%` }}>
            {text}
          </span>
        ))}
      </span>
    </span>
  )
}
