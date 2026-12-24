import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { FastForward, Hammer, RotateCcw } from 'lucide-react'
import { useSessionState } from '@/shared/session'
import { Button, Code, Panel, Rich, Segmented } from '@/shared/ui'
import { Goals } from '../ui/Goals'
import { Board, type Phase } from './Board'
import { build, FIRST_VERSIONS, isFast, isSlim, type Build, type Change, type Step, type Versions } from './build'
import { buildLog, runLog } from './log'
import { FIRST_RECIPE, setBase, setOrder, setStages, type Recipe } from './recipe'
import { LogView, Result } from './Result'
import { CHANGES, forecast, GOAL_TEXT } from './texts'

interface Bench {
  recipe: Recipe
  change: Change
  versions: Versions
  cache: string[]
  last: Build | null
  before: { seconds: number; size: number } | null
  /** После сборки что-то поменяли: на доске уже не итог, а то, что будет в следующий раз. */
  dirty: boolean
}

/** Образ вчера уже собирали: в кэше лежат все его слои. */
function start(): Bench {
  const { versions, cache } = build(FIRST_RECIPE, 'none', FIRST_VERSIONS, [])
  return { recipe: FIRST_RECIPE, change: 'code', versions, cache, last: null, before: null, dirty: true }
}

/** Сколько миллисекунд строка собирается на экране: минута сборки проходит за пару секунд. */
const pace = (step: Step) => (step.state === 'note' || step.state === 'skipped' ? 0 : step.state === 'cached' ? 110 : step.state === 'failed' ? 900 : Math.min(2100, Math.max(260, step.seconds * 55)))

/** «Сборка образа»: переставь строки Dockerfile и смотри, что Docker возьмёт готовым, а что соберёт заново. */
export default function ImageStand() {
  const [bench, setBench] = useSessionState<Bench>('delivery-image', start)
  /** Номер строки, которая собирается сейчас. null - сборка закончена. */
  const [at, setAt] = useState<number | null>(null)
  const calm = useReducedMotion()
  const result = useRef<HTMLDivElement>(null)
  const { recipe, change, last, dirty } = bench

  const next = build(recipe, change, bench.versions, bench.cache)
  const steps = dirty || !last ? next.steps : last.steps
  const phase: Phase = dirty || !last ? 'plan' : at === null ? 'done' : 'run'

  const step = at === null ? undefined : steps[at]
  const pause = step && pace(step)
  useEffect(() => {
    if (at === null || pause === undefined) return
    const timer = setTimeout(() => setAt(at + 1 < steps.length ? at + 1 : null), pause)
    return () => clearTimeout(timer)
  }, [at, pause, steps.length])

  // Итог может оказаться ниже края экрана: показываем его сами, раз сборку только что запустили.
  const ran = useRef(false)
  useEffect(() => {
    if (at !== null) ran.current = true
    else if (ran.current) {
      ran.current = false
      result.current?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
    }
  }, [at, calm])

  const update = (patch: Partial<Bench>) => {
    setAt(null)
    ran.current = false
    setBench({ ...bench, ...patch, dirty: true })
  }
  const run = () => {
    setBench({ ...bench, versions: next.versions, cache: next.cache, last: next, before: last && { seconds: last.seconds, size: last.size }, dirty: false })
    setAt(calm ? null : 0)
  }

  const running = at === null || !last ? null : last.prepare + last.steps.slice(0, at).reduce((sum, item) => sum + item.seconds, 0)
  const done = phase === 'done' ? last : null
  return (
    <div className="space-y-4">
      <Goals
        goals={[
          { id: 'image-fast', ...GOAL_TEXT.fast, reached: done !== null && isFast(done) },
          { id: 'image-slim', ...GOAL_TEXT.slim, reached: done !== null && isSlim(done) },
        ]}
      />
      <div className="grid items-start gap-4 min-[1320px]:grid-cols-[minmax(0,1fr)_27.5rem]">
        <Panel aria-label="Сборка образа" className="space-y-3 p-4">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
            <div>
              <p className="mb-1 text-[15px] font-semibold">Что изменилось с прошлой сборки</p>
              <Segmented label="Что изменилось с прошлой сборки" options={[...CHANGES]} value={change} onChange={(value) => update({ change: value })} />
            </div>
            <div className="flex gap-2">
              <Button look="ghost" onClick={() => update(start())}>
                <RotateCcw aria-hidden className="size-4" />
                Сначала
              </Button>
              {phase === 'run' ? (
                <Button className="w-36" onClick={() => setAt(null)}>
                  <FastForward aria-hidden className="size-4" />
                  К итогу
                </Button>
              ) : (
                <Button look="primary" className="w-36" onClick={run}>
                  <Hammer aria-hidden className="size-4" />
                  Собрать
                </Button>
              )}
            </div>
          </div>

          <Board recipe={recipe} steps={steps} phase={phase} at={at ?? 0} pace={pace} onOrder={(stage, order) => update({ recipe: setOrder(recipe, stage, order) })} />

          <div role="group" aria-label="Как собирать" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
            <div className="flex items-center gap-2">
              <span>Базовый образ</span>
              <Segmented
                label="Базовый образ"
                options={[
                  { value: 'full', label: 'полный' },
                  { value: 'slim', label: 'slim' },
                ]}
                value={recipe.base}
                onChange={(base) => update({ recipe: setBase(recipe, base) })}
              />
            </div>
            <label className="flex min-h-9 cursor-pointer items-center gap-2">
              <input type="checkbox" className="size-5 accent-ink" checked={recipe.ignore} onChange={(event) => update({ recipe: { ...recipe, ignore: event.target.checked } })} />
              <span>
                есть <Code>.dockerignore</Code>
              </span>
            </label>
            <label className="flex min-h-9 cursor-pointer items-center gap-2">
              <input type="checkbox" className="size-5 accent-ink" checked={recipe.twoStages} onChange={(event) => update({ recipe: setStages(recipe, event.target.checked) })} />
              сборка в два этапа
            </label>
          </div>

          <div ref={result} className="scroll-mb-4 border-t border-line pt-3">
            <Result last={last} before={bench.before} running={running} forecast={phase === 'plan' ? forecast(next, last === null) : null} />
          </div>
        </Panel>

        <div className="space-y-2">
          {done && <LogView lines={[...buildLog(done), ...runLog(done)]} />}
          <p className="px-1 text-sm">
            <Rich text="Слова отсюда: [[dockerfile]], [[layer]], [[base-image]], [[multi-stage]], [[registry]]." />
          </p>
          <p className="max-w-[78ch] px-1 text-sm text-ink-2">
            Секунды и мегабайты учебные, но того же порядка, что в жизни. Размер здесь — сумма распакованных слоёв, как в <Code>docker history</Code>. Команда <Code>docker images</Code> прибавит к ней ещё и сжатую копию, поэтому её число больше.
            Строк <Code>USER</Code>, <Code>EXPOSE</Code> и <Code>HEALTHCHECK</Code> тут нет: на время и размер они не влияют, но в настоящих Dockerfile встретятся.
          </p>
        </div>
      </div>
    </div>
  )
}
