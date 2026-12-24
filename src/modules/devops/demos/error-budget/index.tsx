import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, CreditCard, Database, Plus, Rocket, ShieldAlert, TriangleAlert, Wrench, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Segmented } from '@/shared/ui'
import { budgetOf, costOf, decide, GOALS, happened, spentOf, timeText, told, TROUBLES, type Decision, type GoalId, type TroubleId } from './logic'

const ICON: Record<TroubleId, LucideIcon> = { release: Rocket, db: Database, pay: CreditCard, cert: ShieldAlert }
const DECISION: Record<Decision, { title: string; icon: LucideIcon; look: string; mark: string }> = {
  go: { title: 'Выкатываем', icon: Check, look: 'bg-ok-soft', mark: 'text-ok' },
  careful: { title: 'Выкатываем осторожно', icon: TriangleAlert, look: 'bg-sunken ring-1 ring-line ring-inset', mark: 'text-ink-2' },
  stop: { title: 'Чиним, а не выкатываем', icon: Wrench, look: 'bg-bad-soft', mark: 'text-bad' },
}
const SLIDE = 'transition-[width] duration-500 motion-reduce:transition-none'

/** Две полосы в одном масштабе: сколько можно не работать и сколько уже не работали. */
function Bars({ goal, chosen }: { goal: GoalId; chosen: readonly TroubleId[] }) {
  const [budget, spent] = [budgetOf(goal), spentOf(chosen)]
  const wide = (minutes: number) => `${(minutes / Math.max(budget, spent)) * 100}%`
  return (
    <div className="space-y-2 text-[15px]">
      <div>
        <p className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span>Можно не работать</span>
          <b className="text-xl font-semibold tabular-nums">{timeText(budget)}</b>
        </p>
        <div aria-hidden className="mt-1 h-7">
          <span className={cx('block h-full min-w-1 rounded-md bg-ok', SLIDE)} style={{ width: wide(budget) }} />
        </div>
      </div>
      <div>
        <p className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span>Уже не работали</span>
          <b className={cx('text-xl font-semibold tabular-nums', spent >= budget && 'text-bad')}>{timeText(spent)}</b>
        </p>
        <div aria-hidden className="mt-1 flex h-7 gap-0.5 overflow-hidden rounded-md bg-sunken ring-1 ring-line ring-inset">
          {TROUBLES.map((trouble) => {
            const Icon = ICON[trouble.id]
            const cost = chosen.includes(trouble.id) ? costOf(trouble) : 0
            return (
              <span key={trouble.id} className={cx('grid h-full shrink-0 place-items-center overflow-hidden bg-bad text-white', SLIDE)} style={{ width: wide(cost) }}>
                <Icon className="size-4" strokeWidth={2.25} />
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Месяц магазина: ученик выбирает цель и добавляет беды, а договор сам говорит, выкатывать или чинить. */
export default function ErrorBudget() {
  const [goal, setGoal] = useState<GoalId>('99.9')
  const [chosen, setChosen] = useState<TroubleId[]>(['release', 'db'])
  const decision = decide(budgetOf(goal), spentOf(chosen))
  const { title, icon: Icon, look, mark } = DECISION[decision]
  const flip = (id: TroubleId) => setChosen(chosen.includes(id) ? chosen.filter((other) => other !== id) : [...happened(chosen).map((trouble) => trouble.id), id])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[15px]">
        <span className="font-medium">Цель на 30 дней</span>
        <Segmented label="Цель на месяц" options={GOALS.map(({ id, text }) => ({ value: id as GoalId, label: text }))} value={goal} onChange={setGoal} />
      </div>

      <Bars goal={goal} chosen={chosen} />

      <div>
        <p className="mb-1.5 text-[15px] font-medium">Что случилось за месяц</p>
        <ul className="grid gap-2 min-[620px]:grid-cols-2">
          {TROUBLES.map((trouble) => {
            const on = chosen.includes(trouble.id)
            const Kind = ICON[trouble.id]
            const Mark = on ? Check : Plus
            return (
              <li key={trouble.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => flip(trouble.id)}
                  className={cx('flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors duration-150', on ? 'border-bad bg-bad-soft' : 'border-line bg-paper hover:border-ink-3 hover:bg-sunken')}
                >
                  <Kind aria-hidden className={cx('size-5 shrink-0', on ? 'text-bad' : 'text-ink-2')} strokeWidth={1.9} />
                  <span className="min-w-0 flex-1 leading-snug">
                    <span className="block text-[15px] font-medium">{trouble.name}</span>
                    <span className="block text-sm text-ink-2">{trouble.text}</span>
                  </span>
                  <span className="shrink-0 text-[15px] font-semibold tabular-nums">{timeText(costOf(trouble))}</span>
                  <Mark aria-hidden className={cx('size-4.5 shrink-0', on ? 'text-bad' : 'text-ink-3')} strokeWidth={2.5} />
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      <div role="status" className={cx('rounded-lg px-4 py-3 transition-colors duration-300', look)}>
        <motion.p key={decision} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="flex items-center gap-2 text-[17px] font-semibold">
          <Icon aria-hidden className={cx('size-5 shrink-0', mark)} strokeWidth={2.25} />
          {title}
        </motion.p>
        <p className="mt-0.5 min-h-[3em] max-w-[72ch] text-[16px]">{told(goal, chosen)}</p>
      </div>
    </div>
  )
}
