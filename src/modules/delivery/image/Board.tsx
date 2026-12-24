import { useEffect, useState, type ReactNode } from 'react'
import { motion, Reorder, useDragControls } from 'framer-motion'
import { ArrowDown, ArrowUp, Check, GripVertical, Hammer, Hourglass, Lock, OctagonX, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { IconButton } from '@/shared/ui'
import type { Step } from './build'
import { moved, stagesOf, type Recipe, type StageId, type StepId } from './recipe'
import { layerName, reasonText, sizeText, timeText } from './texts'

/** plan - что Docker сделает, если нажать «Собрать»; run - собирает; done - что вышло. */
export type Phase = 'plan' | 'run' | 'done'

interface BoardProps {
  recipe: Recipe
  steps: Step[]
  phase: Phase
  /** Какая по счёту строка собирается сейчас. */
  at: number
  /** За сколько секунд на экране проходит строка. */
  pace: (step: Step) => number
  onOrder: (stage: StageId, steps: StepId[]) => void
}

const ROW = 'grid gap-x-3 min-[700px]:grid-cols-[minmax(0,1fr)_20.5rem]'

/** Dockerfile и образ рядом: у каждой строки справа слой, который из неё вышел. */
export function Board({ recipe, steps, phase, at, pace, onOrder }: BoardProps) {
  const [said, setSaid] = useState('')
  const stages = stagesOf(recipe)
  const slides = useSlides(stages.map((stage) => stage.steps.join()).join('|'))
  return (
    <div>
      <div className={cx(ROW, 'mb-1.5 text-[15px] font-semibold')}>
        <h3>Dockerfile</h3>
        <h3 className="max-[699px]:hidden">Образ по слоям</h3>
      </div>
      <div className="space-y-3">
        {stages.map((stage, order) => {
          const offset = order === 0 ? 0 : stages[0]!.steps.length + 1
          const layer = (index: number) => {
            const step = steps[offset + index]
            return step && <Layer step={step} name={layerName(step, recipe.ignore)} look={lookOf(step, phase, offset + index - at)} pace={pace(step)} />
          }
          const shift = (id: StepId, by: -1 | 1) => {
            const next = moved(stage.steps, id, by)
            if (next === stage.steps) return
            onOrder(stage.id, next)
            setSaid(`Теперь это строка ${offset + next.indexOf(id) + 2}`)
          }
          return (
            <section key={stage.id} aria-label={stage.id === 'build' ? 'Первый этап: сборка' : 'Образ'} className={stages.length > 1 ? cx('rounded-lg border-2 p-1.5', stage.id === 'build' ? 'border-dashed border-steel' : 'border-ink-3') : undefined}>
              {stages.length > 1 && <p className="mb-1 px-1 text-sm text-ink-2">{stage.id === 'build' ? 'Первый этап, мастерская: его слои в образ не едут' : 'Второй этап: только это и есть образ'}</p>}
              <div className={cx(ROW, 'py-px')}>
                <Line number={offset + 1} text={stage.from} />
                {layer(0)}
              </div>
              <Reorder.Group as="ol" axis="y" values={stage.steps} onReorder={(next: StepId[]) => onOrder(stage.id, next)}>
                {stage.steps.map((id, index) => (
                  <Row key={id} id={id} slides={slides} number={offset + index + 2} text={steps[offset + index + 1]?.line ?? ''} edge={{ up: index === 0, down: index === stage.steps.length - 1 }} onShift={(by) => shift(id, by)}>
                    {layer(index + 1)}
                  </Row>
                ))}
              </Reorder.Group>
            </section>
          )
        })}
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  )
}

const SLIDE = 0.22
/** Строки едут, только когда поменялся их порядок. Сдвинулась вся страница - они просто стоят на своих местах, а не догоняют её. */
function useSlides(order: string): boolean {
  const [settled, setSettled] = useState(order)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(order), SLIDE * 1000 + 60)
    return () => clearTimeout(timer)
  }, [order])
  return settled !== order
}

/** Строка, которую таскают. Мышкой - за любое место, кроме кнопок, пальцем - только за ручку: иначе страница не прокрутится. */
function Row({ id, slides, number, text, edge, onShift, children }: { id: StepId; slides: boolean; number: number; text: string; edge: { up: boolean; down: boolean }; onShift: (by: -1 | 1) => void; children: ReactNode }) {
  const controls = useDragControls()
  return (
    <Reorder.Item
      value={id}
      layout="position"
      dragListener={false}
      dragControls={controls}
      tabIndex={-1}
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button === 0 && !(event.target as Element).closest('button')) controls.start(event)
      }}
      transition={{ duration: SLIDE, layout: { duration: slides ? SLIDE : 0 } }}
      whileDrag={{ boxShadow: '0 8px 20px -6px rgb(23 35 43 / 0.4)' }}
      className={cx(ROW, 'cursor-grab rounded-lg bg-paper py-px select-none active:cursor-grabbing')}
    >
      <Line
        number={number}
        text={text}
        handle={
          <span
            aria-hidden
            onPointerDown={(event) => {
              if (event.pointerType !== 'mouse') controls.start(event)
            }}
            className="grid w-6 shrink-0 touch-none place-items-center self-stretch text-ink-3"
          >
            <GripVertical className="size-4.5" />
          </span>
        }
        buttons={
          <span className="flex shrink-0">
            <Shift label={`Поднять строку ${text}`} icon={ArrowUp} edge={edge.up} onClick={() => onShift(-1)} />
            <Shift label={`Опустить строку ${text}`} icon={ArrowDown} edge={edge.down} onClick={() => onShift(1)} />
          </span>
        }
      />
      {children}
    </Reorder.Item>
  )
}

/** На краю кнопка гаснет, но фокус не теряет: иначе с клавиатуры пришлось бы искать строку заново. */
const Shift = ({ label, icon: Icon, edge, onClick }: { label: string; icon: LucideIcon; edge: boolean; onClick: () => void }) => (
  <IconButton look="ghost" size="sm" label={label} aria-disabled={edge} onClick={onClick} className={cx('min-h-9 min-w-9', edge && 'cursor-default! opacity-30')}>
    <Icon aria-hidden className="size-4.5" />
  </IconButton>
)

function Line({ number, text, handle, buttons }: { number: number; text: string; handle?: ReactNode; buttons?: ReactNode }) {
  return (
    <div className="flex min-h-10 min-w-0 items-center rounded-md bg-sunken pr-1">
      {handle ?? (
        <span title="FROM всегда первая: с неё образ начинается" className="grid w-6 shrink-0 place-items-center text-steel">
          <Lock aria-label="Стоит первой всегда" className="size-4" />
        </span>
      )}
      <span className="w-5 shrink-0 pr-1.5 text-right font-mono text-[13px] text-ink-3 tabular-nums">{number}</span>
      <code className="min-w-0 flex-1 py-1.5 font-mono text-[13px] leading-[1.45] [font-variant-ligatures:none] [overflow-wrap:anywhere]">{text}</code>
      {buttons}
    </div>
  )
}

type Look = 'ready' | 'stale' | 'wait' | 'run' | 'cached' | 'built' | 'failed' | 'skipped' | 'note'

/** ahead - сколько строк осталось до этой: меньше нуля уже позади. */
function lookOf(step: Step, phase: Phase, ahead: number): Look {
  if (step.state === 'note') return 'note'
  if (phase === 'plan') return step.state === 'cached' ? 'ready' : 'stale'
  if (phase === 'run' && ahead >= 0) return ahead === 0 && step.state !== 'skipped' ? 'run' : 'wait'
  return step.state
}

const LOOK: Record<Exclude<Look, 'note'>, { icon: LucideIcon; box: string; mark: string }> = {
  ready: { icon: Check, box: 'border-ok/35 bg-ok-soft', mark: 'text-ok' },
  cached: { icon: Check, box: 'border-ok/35 bg-ok-soft', mark: 'text-ok' },
  stale: { icon: Hammer, box: 'border-dashed border-ink-3 bg-paper', mark: 'text-ink-2' },
  run: { icon: Hammer, box: 'border-ink-3 bg-paper', mark: 'text-ink' },
  built: { icon: Hammer, box: 'border-ink-3 bg-ink/10', mark: 'text-ink' },
  failed: { icon: OctagonX, box: 'border-bad bg-bad-soft', mark: 'text-bad' },
  wait: { icon: Hourglass, box: 'border-dashed border-line bg-paper', mark: 'text-steel' },
  skipped: { icon: Hourglass, box: 'border-dashed border-line bg-paper', mark: 'text-steel' },
}

function statusOf(step: Step, look: Look): string {
  const why = reasonText(step.why, step.id)
  if (look === 'ready') return 'готов с прошлого раза'
  if (look === 'cached') return 'взят готовым'
  if (look === 'stale' || look === 'built') return why ? `заново: ${why}` : 'заново'
  if (look === 'run') return step.state === 'cached' ? 'взят готовым' : 'собирается…'
  if (look === 'failed') return 'здесь сборка сломалась'
  return look === 'skipped' ? 'до него не дошло' : 'ждёт своей очереди'
}

function Layer({ step, name, look, pace }: { step: Step; name: string; look: Look; pace: number }) {
  if (look === 'note') return <p className="flex min-h-9 items-center px-3 text-[13px] text-ink-2 min-[700px]:min-h-10">Слоя нет: это запись, что запускать.</p>
  const { icon: Icon, box, mark } = LOOK[look]
  const status = statusOf(step, look)
  return (
    <div className={cx('relative flex min-h-10 items-center gap-2.5 overflow-hidden rounded-md border px-2.5 py-0.5 transition-colors duration-200', box)}>
      {look === 'run' && step.state !== 'cached' && <motion.span aria-hidden initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: pace / 1000, ease: 'linear' }} className="absolute inset-0 origin-left bg-ink/15" />}
      <Icon aria-hidden className={cx('relative size-4.5 shrink-0', mark)} strokeWidth={2.2} />
      <span className="relative min-w-0 flex-1 leading-tight">
        <span className={cx('block text-[15px] font-medium', (look === 'wait' || look === 'skipped') && 'text-ink-3')}>{name}</span>
        <span className={cx('block text-[13px]', look === 'failed' ? 'text-bad' : 'text-ink-2')}>{status}</span>
      </span>
      {step.state !== 'failed' && look !== 'wait' && look !== 'skipped' && (
        <span className="relative shrink-0 text-right leading-tight tabular-nums">
          <span className="block text-[15px] font-medium">{sizeText(step.size)}</span>
          {look === 'built' && <span className="block text-[13px] text-ink-2">{timeText(step.seconds)}</span>}
        </span>
      )}
    </div>
  )
}
