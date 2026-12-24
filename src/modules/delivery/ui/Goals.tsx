import { useEffect } from 'react'
import { Check } from 'lucide-react'
import { cx } from '@/shared/cx'
import { workInfo, type WorkId } from '@/shared/devops/works'
import { Panel, Rich } from '@/shared/ui'
import { useApp } from '@/store'

export interface Goal {
  id: WorkId
  /** Что сделать, глаголом: «Собери образ после правки кода быстрее 5 секунд». */
  ask: string
  /** Получилось прямо сейчас. */
  reached: boolean
  /** Что это значит в жизни: показывается, когда получилось. */
  won: string
}

/** Цели стенда: видно, чего добиваться, и отметка остаётся навсегда, даже если потом всё переиграть. */
export function Goals({ goals }: { goals: Goal[] }) {
  const done = useApp((s) => s.worksDone)
  const finish = useApp((s) => s.finishDevWork)
  const fresh = goals.filter((goal) => goal.reached && !done[goal.id]).map((goal) => goal.id)
  useEffect(() => fresh.forEach(finish))
  const next = goals.find((goal) => !done[goal.id])
  return (
    <Panel aria-label="Чего добиться" className="p-4">
      <h2 className="text-[15px] font-semibold">Чего добиться</h2>
      <ol className={cx('mt-2 grid gap-x-6 gap-y-3', goals.length > 1 && 'min-[820px]:grid-cols-2')}>
        {goals.map((goal, index) => {
          const ok = done[goal.id] ?? false
          return (
            <li key={goal.id} className="flex gap-3">
              <span aria-hidden className={cx('grid size-7 shrink-0 place-items-center rounded-md text-[15px] font-semibold tabular-nums', ok ? 'bg-ok-soft text-ok' : goal === next ? 'bg-tape' : 'bg-ink/8 text-ink-2')}>
                {ok ? <Check className="size-4.5" strokeWidth={2.5} /> : index + 1}
              </span>
              <div className="text-[15px]">
                <h3 className="font-semibold">
                  {workInfo(goal.id).title}
                  {ok && <span className="sr-only">, сделано</span>}
                </h3>
                <p aria-live="polite" className="text-ink-2">
                  <Rich text={ok ? goal.won : goal.ask} />
                </p>
              </div>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}
