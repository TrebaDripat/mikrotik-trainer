import { useMemo, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Pause, Play, Rocket, Undo2, Users } from 'lucide-react'
import { cx } from '@/shared/cx'
import { useSessionState } from '@/shared/session'
import { Button, Panel, Rich, Segmented } from '@/shared/ui'
import { Goals } from '../ui/Goals'
import { canaryReached, LEAD, outcomeAt, percent, simulate, zeroReached, type Build, type Outcome, type Plan, type Way } from './logic'
import { Results } from './Results'
import { Scene } from './Scene'
import { Timeline } from './Strip'
import { BUILDS, idle, story, WAYS } from './texts'
import { usePlay } from './usePlay'

interface Bench {
  way: Way
  build: Build
  check: boolean
  /** Идущая или законченная выкатка; null - магазин просто работает. */
  run: Plan | null
  second: number
  /** Последняя попытка по каждому сочетанию способа, версии и проверки. */
  tried: Plan[]
}
const start = (): Bench => ({ way: 'recreate', build: 'good', check: true, run: null, second: 0, tried: [] })
const sameTry = (a: Plan, b: Plan) => a.way === b.way && a.build === b.build && a.check === b.check

const SPEEDS = [
  { value: '1', label: '×1' },
  { value: '2', label: '×2' },
  { value: '5', label: '×5' },
] as const

/** «Выкатка»: восемь копий, поток покупателей и четыре способа поменять версию на ходу. */
export default function RolloutStand() {
  const [bench, setBench] = useSessionState<Bench>('delivery-rollout', start)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]['value']>('2')
  const { way, build, check, run, second, tried } = bench
  const plan = useMemo<Plan>(() => run ?? { way, build, check }, [run, way, build, check])
  const frames = useMemo(() => simulate(plan), [plan])
  const last = frames.length - 1
  const tick = 1000 / Number(speed)
  const stage = useRef<HTMLDivElement>(null)
  const calm = useReducedMotion()

  const show = (next: number) => setBench({ ...bench, second: next, tried: run && next >= last ? [...tried.filter((old) => !sameTry(old, run)), run] : tried })
  const { playing, setOn } = usePlay({ second, last: run ? last : 0, tick, onSecond: show })

  /** Новые условия: прежняя выкатка к ним уже не относится. */
  const setUp = (patch: Partial<Bench>) => {
    setOn(false)
    setBench({ ...bench, ...patch, run: null, second: 0 })
  }
  const go = (next: Plan, from: number) => {
    setBench({ ...bench, run: next, second: from })
    setOn(true)
    // Полоса покупателей и счёт могут оказаться ниже края экрана.
    stage.current?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
  }

  const now = outcomeAt(frames, plan, second)
  const { phase } = now
  const canBack = run !== null && second >= LEAD && phase !== 'back' && phase !== 'returned'
  const canAll = run !== null && phase === 'watch'
  // Лента «нажми сюда» - только когда ждать дальше незачем: плохая версия показала себя.
  const urge = canBack && build !== 'good' && (phase === 'stuck' || phase === 'done' || (phase === 'watch' && now.failedNew > 0))
  const [title, text] = run ? story(plan, frames, second) : idle(way)
  const goals = useMemo(() => ({ zero: tried.some(zeroReached), canary: tried.some(canaryReached) }), [tried])

  return (
    <div className="space-y-3">
      <Goals
        goals={[
          { id: 'rollout-zero', ask: 'Выкати хорошую версию на все копии так, чтобы ни один покупатель не увидел ошибку.', reached: goals.zero, won: 'Новая версия у всех, и никто ничего не заметил. Так выкатывают среди дня, не дожидаясь ночи.' },
          { id: 'rollout-canary', ask: 'Пусть версию с ошибкой увидят не больше 5 % покупателей. Потом откати её.', reached: goals.canary, won: 'Плохую версию увидел один покупатель из двадцати, остальные о ней не узнали.' },
        ]}
      />

      <div ref={stage} className="scroll-my-3">
        <Panel aria-label="Выкатка" className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Label text="Способ" />
            <Segmented label="Способ выкатки" options={[...WAYS]} value={way} onChange={(value) => setUp({ way: value })} />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Label text="Версия" />
            <Segmented label="Какая новая версия" options={[...BUILDS]} value={build} onChange={(value) => setUp({ build: value })} />
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-[15px]">
              <input type="checkbox" className="size-5 accent-ink" checked={check} onChange={(event) => setUp({ check: event.target.checked })} />
              Проверка здоровья
            </label>
            <span className="text-[14px] text-ink-2">
              <Rich text="[[health-check|что это]]" />
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <Button look="primary" onClick={() => go({ way, build, check }, 0)}>
              <Rocket aria-hidden className="size-4" />
              Выкатить
            </Button>
            <Button disabled={!canBack} className={cx(urge && 'border-ink bg-tape hover:bg-tape')} onClick={() => go({ ...plan, allAt: plan.allAt !== undefined && plan.allAt <= second ? plan.allAt : undefined, backAt: second + 1 }, second)}>
              <Undo2 aria-hidden className="size-4" />
              Откатить
            </Button>
            {way === 'canary' && (
              <Button disabled={!canAll} onClick={() => go({ ...plan, backAt: undefined, allAt: second + 1 }, second)}>
                <Users aria-hidden className="size-4" />
                Пустить всех
              </Button>
            )}
            <label className="flex min-w-32 flex-1 items-center gap-2 px-1 text-[14px] text-ink-2 max-[640px]:basis-full">
              <span className="sr-only">Время</span>
              <input
                type="range"
                min={0}
                max={last}
                value={second}
                disabled={!run}
                aria-valuetext={`${second} с`}
                title="Время можно отмотать назад и откатить раньше"
                onChange={(event) => {
                  setOn(false)
                  show(Number(event.target.value))
                }}
                className="h-9 min-w-0 flex-1 accent-ink"
              />
              <span className="w-9 text-right font-medium text-ink tabular-nums">{second} с</span>
            </label>
            <Button disabled={!run || second >= last} className="w-30" onClick={() => setOn(!playing)}>
              {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
              {playing ? 'Пауза' : 'Дальше'}
            </Button>
            <Segmented label="Скорость" options={[...SPEEDS]} value={speed} onChange={setSpeed} />
          </div>

          <p role="status" className="min-h-11 text-[15px] leading-[22px]">
            <b className="font-semibold">{title}</b> <Rich text={text} />
          </p>
          <Scene frames={frames} second={second} check={check} tick={tick} playing={playing} live={run !== null} />
          <Timeline frames={frames} second={run ? second : -1} plan={plan} />
          <Counters outcome={now} live={run !== null} />
        </Panel>
      </div>

      <Results tried={tried} />
      <p className="max-w-[80ch] px-1 text-[15px] text-ink-2">
        <Rich text="Балансировщик здесь простой: отдаёт покупателю то, что ответила копия. Настоящий `nginx` умеет спросить соседнюю, если первая не отозвалась, и часть ошибок прячет. Секунды тоже учебные: в жизни копия просыпается и по полминуты." />
      </p>
    </div>
  )
}

const Label = ({ text }: { text: string }) => <span className="w-16 text-[15px] font-semibold max-[640px]:w-full">{text}</span>

/** Счёт на эту секунду: кто что увидел и во что обошёлся способ. */
function Counters({ outcome: { total, onNew, failed, extra, back, phase }, live }: { outcome: Outcome; live: boolean }) {
  const items = [
    { label: 'Покупателей', value: live ? String(total) : '—' },
    { label: 'Попали на новую', value: live ? `${onNew} (${percent(onNew, total)})` : '—' },
    { label: 'Получили ошибку', value: live ? `${failed} (${percent(failed, total)})` : '—', tone: live && (failed ? 'text-bad' : 'text-ok') },
    { label: 'Лишних копий', value: live ? String(extra) : '—' },
    { label: 'Откат', value: back !== null ? `${back} с` : phase === 'back' ? 'идёт' : '—' },
  ]
  return (
    <dl aria-label="Счёт" className="grid grid-cols-2 gap-x-6 gap-y-2 border-t border-line pt-3 min-[560px]:grid-cols-3 min-[760px]:grid-cols-5">
      {items.map(({ label, value, tone }) => (
        <div key={label}>
          <dt className="text-[14px] leading-tight text-ink-2">{label}</dt>
          <dd className={cx('text-[19px] leading-snug font-semibold tabular-nums', tone)}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
