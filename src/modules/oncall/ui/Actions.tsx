import { useRef } from 'react'
import { motion } from 'framer-motion'
import { Check, Hourglass, Minus, TriangleAlert, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Panel } from '@/shared/ui'
import { clockAt, deedsOf, viewOf, type Shift } from '../engine'
import { dayWord } from '../scale'
import type { Action, Incident } from '../types'
import { Words } from './Words'

/** Чем кончилось действие: словом и значком. */
export const VERDICT: Record<Action['effect'], { text: string; icon: LucideIcon; color: string }> = {
  fix: { text: 'Сработало', icon: Check, color: 'text-ok' },
  relief: { text: 'Выиграли время', icon: Hourglass, color: 'text-ink' },
  nothing: { text: 'Не помогло', icon: Minus, color: 'text-ink-2' },
  harm: { text: 'Стало хуже', icon: TriangleAlert, color: 'text-bad' },
}

export function Verdict({ effect }: { effect: Action['effect'] }) {
  const { text, icon: Icon, color } = VERDICT[effect]
  return (
    <span className={cx('font-semibold whitespace-nowrap', color)}>
      <Icon aria-hidden className="mr-1 inline size-4 align-[-0.15em]" strokeWidth={2.5} />
      {text}
    </span>
  )
}

/** Номер сделанного: тот же стоит флажком на графиках. */
export const DeedNumber = ({ children }: { children: number }) => <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[13px] leading-none font-semibold text-white tabular-nums">{children}</span>

/** Что можно сделать. Сделанное остаётся на месте с номером, временем и тем, что вышло. */
export function Actions({ incident, shift, onAct, onWait }: { incident: Incident; shift: Shift; onAct: (id: string) => void; onWait: (minutes: number) => void }) {
  const deeds = deedsOf(incident, shift.done)
  const left = incident.actions.length - deeds.length
  /** Только что нажатое: кнопка превратится в рассказ о том, что вышло, и фокус должен остаться на нём. */
  const pressed = useRef<string | null>(null)
  return (
    <Panel aria-label="Что сделать" className="p-3.5">
      <h2 className="text-[17px] font-semibold">Что сделать</h2>
      <ul className="mt-2 space-y-1.5">
        {incident.actions.map((action) => {
          const deed = deeds.find((item) => item.action === action)
          return (
            <li key={action.id}>
              {deed ? (
                <motion.div
                  ref={(node) => {
                    if (!node || pressed.current !== action.id) return
                    pressed.current = null
                    node.focus({ preventScroll: true })
                  }}
                  tabIndex={-1}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.3 }}
                  className="flex gap-2.5 rounded-lg py-1.5"
                >
                  <DeedNumber>{deed.number}</DeedNumber>
                  <div className="min-w-0 text-[15px] leading-snug">
                    <p className="font-semibold">
                      <Words text={action.label} />
                    </p>
                    <p className="text-[14px] text-ink-2 tabular-nums">
                      {clockAt(incident, deed.t)}, <Verdict effect={action.effect} />
                    </p>
                    <p className="mt-0.5">
                      <Words text={action.says} />
                    </p>
                  </div>
                </motion.div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    pressed.current = action.id
                    onAct(action.id)
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-line px-3 py-1.5 text-left text-[15px] leading-snug transition-colors duration-150 hover:border-ink-3 hover:bg-sunken active:bg-ground"
                >
                  <span>
                    <Words text={action.label} />
                  </span>
                  <span className="shrink-0 text-[14px] text-ink-2 tabular-nums">{Math.max(1, action.minutes)} мин</span>
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {left === 0 && <p className="mt-2 text-[15px] text-ink-2">Сделано всё, что можно. Подожди пару минут: ремонт действует не сразу.</p>}
      <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
        <Button size="sm" className="min-h-9 flex-1 px-1.5! whitespace-nowrap" onClick={() => onWait(1)}>
          Подождать минуту
        </Button>
        <Button size="sm" className="min-h-9 flex-1 px-1.5! whitespace-nowrap" onClick={() => onWait(5)}>
          Подождать пять
        </Button>
      </div>
    </Panel>
  )
}

/** Что меняли за сутки. Время - кнопка: она ставит черту на графиках в ту же минуту. */
export function Changes({ incident, now, onShow }: { incident: Incident; now: number; onShow: (t: number) => void }) {
  const { from } = viewOf(incident, now)
  const changes = [...incident.changes].sort((a, b) => a.before - b.before)
  return (
    <Panel aria-label="Что меняли за сутки" className="p-3.5">
      <h2 className="text-[17px] font-semibold">Что меняли за сутки</h2>
      {changes.length === 0 ? (
        <p className="mt-1 text-[15px]">Ничего: ни выкаток, ни настроек.</p>
      ) : (
        <>
          <p className="text-[14px] text-ink-2">Нажми на время, и графики покажут эту минуту.</p>
          <ul className="mt-1 text-[15px] leading-snug">
            {changes.map(({ before, text }) => {
              const [day, time] = [dayWord(incident, -before), clockAt(incident, -before)]
              return (
                <li key={`${before} ${text}`} className="flex items-baseline gap-2.5">
                  {-before >= from ? (
                    <button type="button" aria-label={`${day}${time}, показать на графиках`} onClick={() => onShow(-before)} className="-ml-2 min-h-9 w-15 shrink-0 rounded-md px-2 text-left font-medium tabular-nums underline underline-offset-4 transition-colors duration-150 hover:bg-tape-soft">
                      {time}
                    </button>
                  ) : (
                    <span className="flex min-h-9 w-13 shrink-0 items-center text-ink-2 tabular-nums">{time}</span>
                  )}
                  <span>
                    {day && <span className="text-ink-2">{day[0]!.toUpperCase() + day.slice(1, -2)}. </span>}
                    <Words text={text} />
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Panel>
  )
}
