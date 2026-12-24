import { useMemo, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { CircleAlert, Maximize2, PhoneCall, TriangleAlert, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, IconButton, Panel, Rich } from '@/shared/ui'
import { boundBelow, clockAt, deedsOf, isBad, pointsOf, read, viewOf, type Point, type Shift } from '../engine'
import { amount, axisOf, dayWord, SIGNALS, tick, timeLabel, timeTicks, toCall } from '../scale'
import type { Incident, Signal } from '../types'
import { DeedNumber } from './Actions'
import { Plot, serviceColor, type Mark, type PlotProps } from './Plot'
import { Words } from './Words'

interface Series {
  key: string
  signal: Signal
  points: Point[]
  axis: number[]
}

/** Тонкая линия с кружком: своя полоса у браузера слишком жирная рядом с графиками. */
const SLIDER = cx(
  'h-9 w-full cursor-pointer appearance-none bg-transparent',
  '[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-steel',
  '[&::-webkit-slider-thumb]:-mt-1.5 [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-ink',
  '[&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-steel',
  '[&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-ink',
)

/** Плохо ли сейчас - значком и словом, а не только цветом. */
function stateOf(signal: Signal, value: number): { bad: boolean; text: string } | null {
  if (signal.limit === undefined) return null
  const bound = tick(signal.id, signal.limit)
  if (!isBad(signal, value)) return { bad: false, text: `граница ${bound}` }
  return { bad: true, text: `${amount(signal.id, value) === bound ? 'на границе' : boundBelow(signal) ? 'ниже' : 'выше'} ${bound}` }
}

const valueText = (signal: Signal, value: number) => [amount(signal.id, value), SIGNALS[signal.id].unit].filter(Boolean).join(' ')

/** Имя графика, чей он и показание. За границей - значок, у раскрытого ещё и слова. */
function Head({ signal, value, big = false }: { signal: Signal; value: number; big?: boolean }) {
  const state = stateOf(signal, value)
  const { name, full, unit } = SIGNALS[signal.id]
  return (
    <span className={cx('flex flex-1 flex-wrap items-baseline justify-between gap-x-3', big ? 'text-[17px]' : 'text-[15px] @max-[230px]/chart:flex-col')}>
      <span className="flex items-center gap-1.5 font-semibold">
        <span aria-hidden className={cx('h-[3px] w-3 rounded-full bg-current', serviceColor(signal.of))} />
        {big ? full : name} <span className="font-mono text-[0.88em] font-normal text-ink-2">{signal.of}</span>
      </span>
      <span className="flex items-baseline gap-2 whitespace-nowrap">
        {state && big && <span className={cx('text-[15px]', state.bad ? 'font-medium text-bad' : 'text-ink-2')}>{state.text}</span>}
        <span className={cx(state?.bad && 'text-bad')}>
          {state?.bad && <TriangleAlert aria-hidden className="mr-1 inline size-4 align-[-0.12em]" strokeWidth={2.5} />}
          <b className={cx('font-semibold tabular-nums', big ? 'text-[22px]' : 'text-[17px]')}>{amount(signal.id, value)}</b>
          {unit && <span className="text-[14px] text-ink-2"> {unit}</span>}
        </span>
      </span>
    </span>
  )
}

/** Раскрытый график: крупно, с пояснением, что это за число, и расшифровкой отметок. */
function BigChart({ series, value, legend, plot, clock, onClose }: { series: Series; value: number; legend: { key: string; mark: ReactNode; text: string }[]; plot: Omit<PlotProps, 'signal' | 'points' | 'axis'>; clock: (t: number) => string; onClose: () => void }) {
  const { signal } = series
  const { cursor } = plot
  const share = cursor && (cursor.t - plot.view.from) / (plot.view.to - plot.view.from)
  return (
    <section aria-label={`Крупно: ${SIGNALS[signal.id].full} ${signal.of}`} className="mb-2 rounded-lg bg-sunken p-3">
      <div className="flex items-center gap-3">
        <Head signal={signal} value={value} big />
        <IconButton label="Свернуть график" look="ghost" size="sm" className="size-9!" onClick={onClose}>
          <X aria-hidden className="size-4.5" />
        </IconButton>
      </div>
      <p className="mt-0.5 mb-4 max-w-[72ch] text-[15px] leading-snug text-ink-2">
        <Rich text={SIGNALS[signal.id].about} />
      </p>
      <div className="relative">
        <Plot {...plot} {...series} big />
        {cursor && share !== null && (
          <p aria-hidden className={cx('pointer-events-none absolute -top-2 rounded-md bg-ink px-2 py-1 text-[14px] whitespace-nowrap text-white tabular-nums', share > 0.6 ? '-translate-x-full' : '')} style={{ left: `calc(3.5rem + (100% - 3.5rem) * ${share} ${share > 0.6 ? '-' : '+'} 8px)` }}>
            <b className="font-semibold">{valueText(signal, cursor.v)}</b> в {clock(cursor.t)}
          </p>
        )}
      </div>
      <ul aria-label="Отметки на графиках" className="mt-7 flex flex-wrap gap-x-4 gap-y-1 text-[14px] text-ink-2">
        {legend.map(({ key, mark, text }) => (
          <li key={key} className="flex items-center gap-1.5">
            {mark}
            <span>
              <Words text={text} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Все сигналы на одном времени. Указатель на любом графике показывает ту же минуту на остальных: так видно, где началось раньше.
 * Полоса сверху делает то же с клавиатуры и пальцем.
 */
export function Charts({ incident, shift, at, onAt }: { incident: Incident; shift: Shift; at: number | null; onAt: (t: number | null) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const { done, now } = shift
  const view = viewOf(incident, now)
  const series = useMemo(
    () =>
      incident.signals.map((signal): Series => {
        const points = pointsOf(incident, signal, done, now)
        return { key: `${signal.id} ${signal.of}`, signal, points, axis: axisOf(signal, points) }
      }),
    [incident, done, now],
  )
  const deeds = deedsOf(incident, done)
  const marks: Mark[] = [...(shift.read ? [{ kind: 'start', t: 0 } satisfies Mark] : []), { kind: 'alert', t: incident.alertAt }, ...deeds.map(({ t, number }): Mark => ({ kind: 'deed', t, number }))]
  const moment = Math.min(at ?? now, now)
  const readAt = (signal: Signal) => read(incident, signal, done, moment)
  const clock = (t: number) => clockAt(incident, t)
  const when = `${dayWord(incident, moment)}${clock(moment)}`
  const plotFor = (signal: Signal, most: number) => ({
    view,
    times: timeTicks(incident, view, most).map((t) => ({ t, text: timeLabel(incident, view, t) })),
    marks,
    cursor: at === null ? null : { t: moment, v: readAt(signal) },
    onPoint: onAt,
  })
  const beyond = series.filter(({ signal }) => isBad(signal, readAt(signal))).map(({ signal }) => `${SIGNALS[signal.id].full} ${signal.of} ${valueText(signal, readAt(signal))}`)
  const opened = series.find(({ key }) => key === open)

  return (
    <Panel aria-label="Графики" className="@container p-2">
      <div className="flex flex-wrap items-center gap-x-3 px-2 pt-1 pb-1">
        <h2 className="text-[17px] font-semibold">Графики</h2>
        <label className="flex min-w-40 flex-1 items-center max-[560px]:order-last max-[560px]:basis-full">
          <span className="sr-only">Минута на графиках</span>
          <input
            type="range"
            min={view.from}
            max={now}
            value={moment}
            aria-valuetext={`${when}, ${toCall(incident, moment)}. ${beyond.length ? `За границей: ${beyond.join('; ')}` : 'За границей ничего нет'}`}
            onChange={(event) => onAt(Number(event.target.value) === now ? null : Number(event.target.value))}
            className={SLIDER}
          />
        </label>
        <p className="text-[15px] tabular-nums">
          <b className="font-semibold">{when}</b> <span className="text-ink-2">{at === null ? 'сейчас' : toCall(incident, moment)}</span>
        </p>
        <Button look="ghost" size="sm" className={cx('-ml-2 min-h-9 px-2!', at === null && 'invisible')} onClick={() => onAt(null)}>
          Сейчас
        </Button>
      </div>

      {opened && (
        <motion.div key={opened.key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
          <BigChart
            series={opened}
            value={readAt(opened.signal)}
            plot={plotFor(opened.signal, 9)}
            clock={clock}
            legend={[
              ...(shift.read ? [{ key: 'start', mark: <CircleAlert aria-hidden className="size-4 text-bad" />, text: `${clock(0)} началось` }] : []),
              { key: 'alert', mark: <PhoneCall aria-hidden className="size-4" />, text: `${clock(incident.alertAt)} звонок` },
              ...deeds.map(({ number, t, action }) => ({ key: action.id, mark: <DeedNumber>{number}</DeedNumber>, text: `${clock(t)} ${action.label}` })),
            ]}
            onClose={() => setOpen(null)}
          />
        </motion.div>
      )}

      <div className="grid grid-cols-2 gap-1 @[860px]:grid-cols-3">
        {series.map(({ key, signal, points, axis }) => {
          const value = readAt(signal)
          const state = stateOf(signal, value)
          return (
            <button
              key={key}
              type="button"
              aria-expanded={key === open}
              aria-label={`${SIGNALS[signal.id].full} ${signal.of}: ${valueText(signal, value)}${state ? `, ${state.text}` : ''}. Раскрыть график`}
              onClick={() => setOpen(key === open ? null : key)}
              className={cx('group @container/chart relative flex min-w-0 flex-col justify-between gap-3.5 rounded-lg p-2 text-left transition-colors duration-150', key === open ? 'bg-sunken' : 'hover:bg-sunken')}
            >
              <Head signal={signal} value={value} />
              <Plot {...plotFor(signal, 4)} signal={signal} points={points} axis={axis} />
              <Maximize2 aria-hidden className="absolute top-12 right-3 size-4 text-ink-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100" />
            </button>
          )
        })}
      </div>
    </Panel>
  )
}
