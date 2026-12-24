import { useEffect, type MouseEvent } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Check, Hand, Lightbulb, MousePointerClick, TriangleAlert } from 'lucide-react'
import { questInfo } from '@/shared/quests'
import { Button, Panel, Tape } from '@/shared/ui'
import { useApp } from '@/store'
import { confirmStep } from '../engine/actions'
import { stepTitle } from '../engine/progress'
import type { QuestDef } from '../engine/types'
import { wayInWords } from './aim'
import { showMove } from './demo'
import { FocusInfo } from './Explain'
import type { QuestNow } from './quest-now'
import { QuietButton } from './QuietButton'
import { useCoach } from './state'
import { Words } from './Words'

/** Сколько висит короткая реплика, мс. */
const NUDGE = 6000
/** Сколько последних сделанных шагов показать: место в колонке нужно текущему. */
const LAST = 2

function Progress({ quest, stageIndex, stepIndex }: { quest: QuestDef; stageIndex: number; stepIndex: number }) {
  const text = `Этап ${stageIndex + 1} из ${quest.stages.length}, шаг ${stepIndex + 1} из ${quest.stages[stageIndex]?.steps.length ?? 0}`
  return (
    <div>
      <p className="text-sm text-ink-2">{text}</p>
      <div aria-hidden className="mt-1.5 flex gap-1">
        {quest.stages.map((stage, index) => (
          <span key={stage.id} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/12">
            <span
              className="block h-full origin-left bg-ink motion-safe:transition-transform motion-safe:duration-200"
              style={{ transform: `scaleX(${index < stageIndex ? 1 : index > stageIndex ? 0 : stepIndex / stage.steps.length})` }}
            />
          </span>
        ))}
      </div>
    </div>
  )
}

/** Шаг квеста: где мы, что нажать, зачем. Глаза ученика на макете, поэтому здесь всё коротко. */
export function StepView({ now }: { now: QuestNow }) {
  const { quest, move, snapshot } = now
  const { stage, stageIndex, step, stepIndex, mistake } = now.progress
  const nudge = useApp((s) => s.nudge)
  const setNudge = useApp((s) => s.setNudge)
  const leaveQuest = useApp((s) => s.leaveQuest)
  const busy = useCoach((s) => s.demo !== null)
  const still = useReducedMotion() ?? false

  useEffect(() => {
    if (!nudge) return
    const timer = setTimeout(() => setNudge(null), NUDGE)
    return () => clearTimeout(timer)
  }, [nudge, setNudge])

  const goal = typeof step.target === 'function' ? step.target(snapshot) : step.target
  const onTheWay = move.target !== goal
  const looking = move.action.do === 'look'
  /** Шаг ведёт к записи с ошибкой: что в ней исправить, скажет mistake, а text и tip написаны про новую. */
  const repairing = step.instead?.(snapshot) != null
  // Шаг просит заполнить поле, а WinBox уже подставил верное: делать нечего, только прочитать.
  const already = looking && typeof step.action === 'function'
  const finished = stage.steps.slice(0, stepIndex)

  const show = (event: MouseEvent<HTMLButtonElement>) => {
    const button = event.currentTarget.getBoundingClientRect()
    void showMove({ x: button.left, y: button.top + button.height / 2 }, still)
  }

  return (
    // На узком экране колонка низкая: задание стоит первым, а вступление и «зачем» под ним.
    <Panel aria-label="Квест" className="flex flex-col gap-4 p-4">
      <header className="space-y-2">
        <h2 className="text-[17px] leading-snug font-semibold">{questInfo(quest.id).title}</h2>
        <Progress quest={quest} stageIndex={stageIndex} stepIndex={stepIndex} />
      </header>

      {stageIndex === 0 && stepIndex === 0 && (
        <p className="text-[15px] max-[1099px]:order-3">
          <Words>{quest.intro}</Words>
        </p>
      )}

      <div className="max-[1099px]:order-2">
        <h3 className="text-[15px] font-semibold">{stage.title}</h3>
        <p className="text-[15px] text-ink-2">
          <Words>{stage.why}</Words>
        </p>
        {finished.length > 0 && (
          <ul aria-label="Уже сделано" className="mt-2 space-y-0.5 text-sm text-ink-2">
            {finished.length > LAST && <li className="pl-5.5">Ещё сделано: {finished.length - LAST}</li>}
            {finished.slice(-LAST).map((item) => (
              <li key={item.id} title={item.title} className="flex items-center gap-1.5">
                <Check aria-hidden className="size-4 shrink-0 text-ok" />
                <span className="truncate">{item.title}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-3 border-t border-line pt-4 max-[1099px]:order-1 max-[1099px]:border-t-0 max-[1099px]:pt-0">
        <div aria-live="polite" className="space-y-2">
          <h4 className="text-xl leading-tight font-semibold text-balance min-[1340px]:text-2xl">
            <Words>{stepTitle(step, snapshot)}</Words>
          </h4>
          {onTheWay && <Tape>{wayInWords(move.target, snapshot)}</Tape>}
          {already && <p className="text-[15px] font-semibold">Здесь уже стоит то, что нужно.</p>}
        </div>
        {!repairing && (
          <p className="text-[17px] leading-normal">
            <Words>{step.text}</Words>
          </p>
        )}
        {mistake && (
          <p role="alert" className="flex gap-2 rounded-lg bg-bad-soft px-3 py-2 text-[15px] text-bad">
            <TriangleAlert aria-hidden className="mt-0.5 size-4.5 shrink-0" />
            <span>
              <Words>{mistake}</Words>
            </span>
          </p>
        )}
        {step.tip && !repairing && (
          <p className="flex gap-2 rounded-lg bg-sunken px-3 py-2 text-[15px] text-ink-2">
            <Lightbulb aria-hidden className="mt-0.5 size-4.5 shrink-0" />
            <span>
              <Words>{step.tip}</Words>
            </span>
          </p>
        )}
        {/* На невысоком экране шаг может не поместиться целиком, а кнопки и реплика нужны всегда: они прилипают к низу колонки. */}
        <div className="sticky bottom-0 bg-paper pt-1 pb-2">
          <div aria-live="polite">
            {nudge && (
              <p className="mb-2 flex gap-2 rounded-lg bg-tape-soft px-3 py-2 text-[15px] font-medium">
                <Hand aria-hidden className="mt-0.5 size-4.5 shrink-0" />
                {nudge.text}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {looking ? (
              <button
                type="button"
                data-wb="coach/confirm"
                onClick={() => confirmStep(step.id)}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-tape px-5 text-[15px] font-semibold text-ink transition-colors duration-150 hover:bg-[#f2c400]"
              >
                <Check aria-hidden className="size-4.5" />
                Понятно
              </button>
            ) : (
              <Button onClick={show} disabled={busy}>
                <MousePointerClick aria-hidden className="size-4.5" />
                Показать
              </Button>
            )}
            <QuietButton onClick={leaveQuest}>Выйти из квеста</QuietButton>
          </div>
        </div>
      </div>
      <FocusInfo quiet />
    </Panel>
  )
}
