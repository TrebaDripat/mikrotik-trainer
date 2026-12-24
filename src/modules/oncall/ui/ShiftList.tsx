import { Check } from 'lucide-react'
import { cx } from '@/shared/cx'
import { useSessionState } from '@/shared/session'
import { Button, Panel, WhyPanel, type Why } from '@/shared/ui'
import { useApp } from '@/store'
import { INCIDENTS } from '../catalog'
import { call, SHIFTS } from '../shift'

const WHY: Why = {
  what: 'Дежурный — тот, кому звонят, когда магазину плохо. Перед ним графики, журналы и короткий список того, что можно сделать.',
  why: 'Магазин торгует и ночью. Чем раньше кто-то посмотрит, тем меньше заказов пропадёт. Порядок всегда один: сначала вернуть работу, причину искать потом.',
  without: 'О поломке узнают утром от покупателей. Ночные заказы уже не вернуть, а следы к утру затёрты.',
  lesson: 'incident',
}

/** Список смен: кто звонит, во сколько и что говорит. */
export function ShiftList() {
  const [open, setOpen] = useSessionState('oncall-why', () => true)
  const done = useApp((s) => s.worksDone)
  const next = SHIFTS.find((work) => !done[work.id])
  return (
    <div className="mx-auto max-w-[1408px] space-y-3 p-3 min-[1340px]:px-6">
      <WhyPanel heading="Телефон на тебе" text={WHY} open={open} onToggle={() => setOpen(!open)} />
      <Panel aria-label="Смены" className="px-4 pt-3 pb-1 sm:px-5">
        <p className="text-[15px] text-ink-2">Каждая смена начинается со звонка. Неверное действие — не проигрыш: оно тратит минуты и показывает, почему не помогло.</p>
        <ol className="mt-2 divide-y divide-line border-t border-line">
          {SHIFTS.map((work, index) => (
            <li key={work.id} aria-current={work === next ? 'step' : undefined} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 py-2">
              <span aria-hidden className={cx('grid size-7 place-items-center rounded-md text-[15px] font-semibold tabular-nums', work === next ? 'bg-tape' : done[work.id] ? 'bg-ok-soft text-ok' : 'bg-ink/8 text-ink-2')}>
                {done[work.id] ? <Check className="size-4.5" /> : index + 1}
              </span>
              <div className="min-w-0">
                <h3 className="text-[15px] leading-snug font-semibold">
                  {work.title}
                  {done[work.id] && <span className="sr-only">, сделано</span>}
                </h3>
                <p className="text-sm leading-snug text-ink-2">
                  <span className="tabular-nums">{INCIDENTS[work.id]!.clock}</span>, {work.kind === 'fix' && `${work.from}. ${work.text}`}
                </p>
              </div>
              <Button look={work === next ? 'primary' : 'secondary'} size="sm" className="min-h-9" aria-label={`${done[work.id] ? 'Ещё раз' : 'Начать'}: ${work.title}`} onClick={() => call(work.id)}>
                {done[work.id] ? 'Ещё раз' : 'Начать'}
              </Button>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  )
}
