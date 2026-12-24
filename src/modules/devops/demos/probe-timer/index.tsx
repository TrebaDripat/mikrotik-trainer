import { useState, type ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Rich, Segmented } from '@/shared/ui'
import { END, simulate, START, told, type Answer, type Run, type Setup } from './logic'

const at = (second: number) => `${(second / END) * 100}%`
const MARKS = [30, 60, 90]

/** Дорожка на общей шкале времени: подпись слева, на узком экране сверху. */
function Lane({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="min-[720px]:grid min-[720px]:grid-cols-[172px_minmax(0,1fr)] min-[720px]:items-center">
      <p className="text-[14px] leading-tight max-[719px]:mb-0.5">
        <b className="font-semibold">{title}</b> <span className="text-ink-2">{hint}</span>
      </p>
      <div className="relative h-7 border-x border-line bg-sunken">
        {MARKS.map((second) => (
          <span key={second} aria-hidden className="absolute inset-y-0 w-px bg-line" style={{ left: at(second) }} />
        ))}
        {children}
      </div>
    </div>
  )
}

/** Подпись на полоске появляется, только если помещается и на телефоне. */
function Bar({ from, to, className, children, fits = 20 }: { from: number; to: number; className: string; children: ReactNode; fits?: number }) {
  return (
    <span className={cx('absolute inset-y-0.5 grid place-items-center overflow-hidden rounded-sm text-[13px] font-medium whitespace-nowrap transition-[left,width] duration-300 motion-reduce:transition-none', className)} style={{ left: at(from), width: at(to - from) }}>
      {to - from >= fits && children}
    </span>
  )
}

/** Ответы на пробу: галочка «да», крестик «нет». */
const Answers = ({ list }: { list: Answer[] }) =>
  list.map(({ at: second, ok }) => {
    const Icon = ok ? Check : X
    return <Icon key={second} aria-hidden className={cx('absolute top-1/2 size-3 -translate-1/2', ok ? 'text-ok' : 'text-bad')} strokeWidth={3.5} style={{ left: at(second) }} />
  })

/** Что в этом запуске видят покупатели. */
function Doors({ run }: { run: Run }) {
  const end = run.killedAt ?? END
  const open = run.openAt ?? end
  const asleep = Math.max(open, Math.min(run.upAt ?? end, end))
  return (
    <>
      {run.from < open && (
        <Bar from={run.from} to={open} fits={30} className="text-ink-2">
          не пускают
        </Bar>
      )}
      {open < asleep && (
        <Bar from={open} to={asleep} className="bg-bad-soft text-bad ring-1 ring-bad ring-inset">
          ошибки
        </Bar>
      )}
      {asleep < end && (
        <Bar from={asleep} to={end} className="bg-ok text-white">
          покупают
        </Bar>
      )}
    </>
  )
}

const PERIODS = ['5', '10', '20'].map((value) => ({ value, label: `${value} с` }))
const FAILURES = ['1', '3', '6'].map((value) => ({ value, label: value }))

/** Пробы на шкале времени: ученик меняет время запуска и числа и видит, когда пустят людей и когда начнётся перезапуск по кругу. */
export default function ProbeTimer() {
  const [setup, setSetup] = useState<Setup>(START)
  const { boot, period, failures, readiness, startup } = setup
  const runs = simulate(setup)
  const checks: { key: 'readiness' | 'startup'; label: string }[] = [
    { key: 'readiness', label: 'readinessProbe' },
    { key: 'startup', label: 'startupProbe' },
  ]

  return (
    <div className="space-y-4">
      <div className="grid gap-x-8 gap-y-3 text-[15px] min-[720px]:grid-cols-[auto_minmax(0,1fr)]">
        <label className="flex min-h-9 flex-wrap items-center gap-x-3">
          <span className="font-medium">
            Программа запускается <b className="inline-block w-[3.1em] font-semibold tabular-nums">{boot} с</b>
          </span>
          <input type="range" min={5} max={90} step={5} value={boot} onChange={(event) => setSetup({ ...setup, boot: Number(event.target.value) })} className="h-9 w-56 max-w-full accent-ink" />
        </label>
        <div className="flex flex-wrap items-center gap-x-5">
          {checks.map(({ key, label }) => (
            <label key={key} className="flex min-h-9 cursor-pointer items-center gap-2 font-mono text-[14px] font-medium">
              <input type="checkbox" className="size-4.5 accent-ink" checked={setup[key]} onChange={(event) => setSetup({ ...setup, [key]: event.target.checked })} />
              {label}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 min-[720px]:col-span-2">
          <span className="flex flex-wrap items-center gap-x-3">
            <span className="font-medium">liveness спрашивает каждые</span>
            <Segmented label="periodSeconds у liveness" options={PERIODS} value={String(period)} onChange={(value) => setSetup({ ...setup, period: Number(value) })} />
          </span>
          <span className="flex flex-wrap items-center gap-x-3">
            <span className="font-medium">и терпит отказов подряд</span>
            <Segmented label="failureThreshold у liveness" options={FAILURES} value={String(failures)} onChange={(value) => setSetup({ ...setup, failures: Number(value) })} />
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <Lane title="Программа" hint="">
          {runs.map((run, index) => {
            const end = run.killedAt ?? END
            const awake = Math.min(run.upAt ?? end, end)
            return (
              <span key={index}>
                <Bar from={run.from} to={awake} className="bg-steel text-ink">
                  запуск
                </Bar>
                {awake < end && (
                  <Bar from={awake} to={end} className="bg-lan text-white">
                    отвечает
                  </Bar>
                )}
                {run.killedAt !== null && (
                  <span className="absolute top-1/2 z-10 grid size-5.5 -translate-1/2 place-items-center rounded-full bg-bad text-white ring-2 ring-paper" style={{ left: at(run.killedAt) }}>
                    <X aria-label={`Контейнер убит на ${run.killedAt}-й секунде`} className="size-3.5" strokeWidth={3.5} />
                  </span>
                )}
              </span>
            )
          })}
        </Lane>
        {startup && (
          <Lane title="startup" hint="проснулся?">
            <Answers list={runs.flatMap((run) => run.startup)} />
          </Lane>
        )}
        <Lane title="liveness" hint="жив?">
          <Answers list={runs.flatMap((run) => run.liveness)} />
        </Lane>
        {readiness && (
          <Lane title="readiness" hint="готов?">
            <Answers list={runs.flatMap((run) => run.readiness)} />
          </Lane>
        )}
        <Lane title="Покупатели" hint="">
          {runs.map((run, index) => (
            <Doors key={index} run={run} />
          ))}
        </Lane>
        <div aria-hidden className="relative h-5 text-[13px] text-ink-2 tabular-nums min-[720px]:ml-[172px]">
          {[0, ...MARKS, END].map((second) => (
            <span key={second} className={cx('absolute whitespace-nowrap', second === END ? '-translate-x-full' : second > 0 && '-translate-x-1/2')} style={{ left: at(second) }}>
              {second} с
            </span>
          ))}
        </div>
      </div>

      <p role="status" className="min-h-[6.2em] max-w-[72ch] text-[16px] sm:min-h-[4.6em]">
        <Rich text={told(setup)} />
      </p>
      <p className="text-[14px] text-ink-2">Время здесь ровное. В жизни первая проверка немного гуляет, а остановка контейнера занимает до 30 секунд.</p>
    </div>
  )
}
