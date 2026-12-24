import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { AppWindow, Check, Clock, Code2, Database, Mail, MailCheck, Power, User, X, Zap, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { PARTS, sights, toggle, told, wires, type Flow, type Mood, type Off, type Part } from './logic'

/** Где часть стоит на схеме и чем нарисована. Цвета те же, что во всех разделах. */
const LOOK: Record<Part, { icon: LucideIcon; color: string; border: string; place: string }> = {
  web: { icon: AppWindow, color: 'text-office', border: 'border-office', place: 'col-start-3 row-start-1' },
  api: { icon: Code2, color: 'text-lan', border: 'border-lan', place: 'col-start-5 row-start-1' },
  cache: { icon: Zap, color: 'text-ink-2', border: 'border-ink-3', place: 'col-start-7 row-start-1' },
  db: { icon: Database, color: 'text-guest', border: 'border-guest', place: 'col-start-5 row-start-3' },
  worker: { icon: Mail, color: 'text-ink-2', border: 'border-ink-3', place: 'col-start-3 row-start-3' },
}

const MOOD: Record<Mood, { icon: LucideIcon; color: string }> = {
  ok: { icon: Check, color: 'text-ok' },
  weak: { icon: Clock, color: 'text-ink-2' },
  bad: { icon: X, color: 'text-bad' },
}

/** Точка едет слоем во весь провод, поэтому хватает transform. */
const RIDE = { right: { x: ['0%', '100%'] }, left: { x: ['0%', '-100%'] }, down: { y: ['0%', '100%'] } }
const DOT = { right: 'top-1/2 left-0 -translate-y-1/2', left: 'top-1/2 right-0 -translate-y-1/2', down: 'top-0 left-1/2 -translate-x-1/2' }

function Wire({ flow, dir, place }: { flow: Flow; dir: 'right' | 'left' | 'down'; place: string }) {
  const still = useReducedMotion()
  const down = dir === 'down'
  return (
    <span aria-hidden className={cx('relative overflow-clip', down ? 'h-8 w-6 justify-self-center' : 'h-6 min-w-0 self-center', place)}>
      <span
        className={cx(
          'absolute transition-colors duration-200',
          down ? 'inset-y-0 left-1/2 -translate-x-1/2' : 'inset-x-0 top-1/2 -translate-y-1/2',
          flow === 'cut' ? (down ? 'border-l-3 border-dashed border-bad' : 'border-t-3 border-dashed border-bad') : cx(down ? 'w-1' : 'h-1', flow === 'live' ? 'bg-ok' : 'bg-line'),
        )}
      />
      {flow === 'live' && !still && (
        <motion.span className="absolute inset-0" animate={RIDE[dir]} transition={{ duration: 0.7, repeat: Infinity, repeatDelay: 0.9, ease: 'linear' }}>
          <span className={cx('absolute size-2.5 rounded-full border-2 border-ok bg-paper', DOT[dir])} />
        </motion.span>
      )}
      {flow === 'cut' && <X className="absolute top-1/2 left-1/2 size-4.5 -translate-1/2 rounded-full bg-paper text-bad max-[389px]:size-3.5" strokeWidth={3} />}
    </span>
  )
}

function Node({ part, role, on, onToggle }: { part: Part; role: string; on: boolean; onToggle: () => void }) {
  const { icon: Icon, color, border, place } = LOOK[part]
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${part}: ${role}`}
      onClick={onToggle}
      className={cx('relative flex min-h-23 min-w-0 flex-col items-center justify-center rounded-lg border-2 px-0.5 py-2 text-center transition-colors duration-200', on ? `${border} bg-paper hover:bg-sunken` : 'border-dashed border-bad bg-bad-soft', place)}
    >
      <span className="flex items-center gap-1.5">
        <Icon aria-hidden className={cx('size-5', on ? color : 'text-ink-3')} strokeWidth={1.9} />
        <Power aria-hidden className={cx('size-4', on ? 'text-ok' : 'text-bad')} strokeWidth={2.6} />
      </span>
      <span className="mt-1 font-mono text-[15px] font-semibold">{part}</span>
      <span className={cx('text-[13px] leading-tight', on ? 'text-ink-2' : 'font-medium text-bad')}>{on ? role : 'не работает'}</span>
    </button>
  )
}

/** Пять частей магазина по кругу: запрос идёт слева направо, письмо возвращается снизу. Любую часть можно выключить. */
export default function RequestChain() {
  // Первый кадр - беда из начала урока: магазин торгует, а письма не уходят.
  const [off, setOff] = useState<Off>(['worker'])
  const flows = wires(off)
  return (
    <div className="space-y-4">
      <div className="grid gap-x-8 gap-y-5 min-[720px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-[15px] text-ink-2">Щёлкни часть, и она выключится.</p>
            <Button size="sm" className="min-h-9" disabled={off.length === 0} onClick={() => setOff([])}>
              Включить всё
            </Button>
          </div>
          <div className="grid grid-cols-[minmax(0,1.25fr)_1rem_minmax(0,1fr)_1rem_minmax(0,1fr)_1rem_minmax(0,1fr)] max-[389px]:grid-cols-[minmax(0,1.15fr)_0.75rem_minmax(0,1fr)_0.75rem_minmax(0,1fr)_0.75rem_minmax(0,1fr)] sm:grid-cols-[minmax(0,1.1fr)_2.25rem_minmax(0,1fr)_2.25rem_minmax(0,1fr)_2.25rem_minmax(0,1fr)]">
            <div className="col-start-1 row-span-3 row-start-1 flex min-w-0 flex-col items-center justify-between rounded-lg border-2 border-wan bg-wan-soft py-4 text-center">
              <span>
                <User aria-hidden className="mx-auto size-6 text-wan" strokeWidth={1.9} />
                <span className="mt-1 block text-[13px] font-semibold sm:text-[14px]">{'Покупа\u00ADтель'}</span>
              </span>
              <span className={cx('text-[13px] leading-tight', flows['worker-buyer'] === 'live' ? 'text-ink' : 'text-ink-3')}>
                <MailCheck aria-hidden className="mx-auto mb-1 size-5.5" strokeWidth={1.9} />
                {flows['worker-buyer'] === 'live' ? 'письмо пришло' : 'писем нет'}
              </span>
            </div>
            <Wire flow={flows['buyer-web']} dir="right" place="col-start-2 row-start-1" />
            <Wire flow={flows['web-api']} dir="right" place="col-start-4 row-start-1" />
            <Wire flow={flows['api-cache']} dir="right" place="col-start-6 row-start-1" />
            <Wire flow={flows['api-db']} dir="down" place="col-start-5 row-start-2" />
            <Wire flow={flows['db-worker']} dir="left" place="col-start-4 row-start-3" />
            <Wire flow={flows['worker-buyer']} dir="left" place="col-start-2 row-start-3" />
            {PARTS.map(({ id, role }) => (
              <Node key={id} part={id} role={role} on={!off.includes(id)} onToggle={() => setOff(toggle(off, id))} />
            ))}
          </div>
        </div>

        <section aria-label="Что видит покупатель">
          <h4 className="mb-1.5 text-[15px] font-semibold">Что видит покупатель</h4>
          <ul className="divide-y divide-line border-y border-line">
            {sights(off).map(({ id, title, mood, word, text }) => {
              const { icon: Icon, color } = MOOD[mood]
              return (
                <li key={id} className="flex gap-2.5 py-2">
                  <Icon aria-hidden className={cx('mt-0.5 size-5 shrink-0', color)} strokeWidth={2.5} />
                  <div className="min-w-0 flex-1 text-[15px] leading-snug">
                    <p className="flex flex-wrap justify-between gap-x-3">
                      <span className="font-semibold">{title}</span>
                      <span className={cx('font-medium', color)}>{word}</span>
                    </p>
                    <motion.p key={text} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="mt-0.5 text-ink-2">
                      <Rich text={text} />
                    </motion.p>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
      <p role="status" className="min-h-[3.2em] max-w-[72ch] text-[16px]">
        <Rich text={told(off)} />
      </p>
    </div>
  )
}
