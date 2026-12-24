import { useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { FastForward, Layers, RotateCcw, Send } from 'lucide-react'
import { cx } from '@/shared/cx'
import { useSessionState } from '@/shared/session'
import { Button, Panel, Segmented } from '@/shared/ui'
import { Goals } from '../ui/Goals'
import { Belt, type Lamp } from './Belt'
import { CHANGES, changeById, type ChangeId } from './changes'
import { FileView } from './FileView'
import type { System } from './files'
import { Journal } from './Journal'
import { logOf } from './logs'
import { advice, duration, goalReached, harmful, move, score, spotOf, STAGES, START_LINE, toggle, travel, verdict, type Line, type StageId } from './logic'
import { Stack } from './Stack'
import { useRide } from './useRide'

interface Bench {
  line: Line
  /** Правки, которые уже проехали по этой ленте. Поменялась лента - все вернулись в стопку. */
  sent: ChangeId[]
  chosen: ChangeId
  stage: StageId
  tuned: boolean
}
const start = (): Bench => ({ line: START_LINE, sent: [], chosen: 'typo', stage: 'build', tuned: false })
const ALL = CHANGES.map((change) => change.id)

const VIEWS = [
  { value: 'journal', label: 'Журнал этапа' },
  { value: 'file', label: 'Конвейер текстом' },
] as const
type View = (typeof VIEWS)[number]['value']

/** «Конвейер»: включи и расставь проверки, отправь правки и посмотри, где каждая остановится. */
export default function PipelineStand() {
  const [bench, setBench] = useSessionState<Bench>('delivery-pipeline', start)
  const [system, setSystem] = useSessionState<System>('delivery-pipeline-file', () => 'github')
  /** На узком экране журнал и файл делят одно место, на широком стоят рядом. */
  const [view, setView] = useState<View>('journal')
  const { line, sent, chosen } = bench
  const belt = useRef<HTMLDivElement>(null)
  const calm = useReducedMotion()

  const arrive = (ids: ChangeId[]) => {
    const now = [...sent.filter((id) => !ids.includes(id)), ...ids]
    // После всей стопки показываем самое поучительное: что дошло, хотя могло не дойти.
    const leaked = ids.find((id) => changeById(id).caughtBy && harmful(travel(line, id)))
    const next = ids.length === 1 ? ids[0]! : (leaked ?? 'slow')
    setBench({ ...bench, sent: now, chosen: next, stage: travel(line, next).path.at(-1)! })
  }
  const { ride, start: go, stop } = useRide(line, arrive)
  const choose = (id: ChangeId) => setBench({ ...bench, chosen: id, stage: sent.includes(id) ? travel(line, id).path.at(-1)! : bench.stage })

  const send = (ids: ChangeId[]) => {
    setBench({ ...bench, sent: sent.filter((id) => !ids.includes(id)) })
    setView('journal')
    // Лотки под этапами и счёт могут оказаться ниже края экрана, а смотреть сейчас нужно на них.
    belt.current?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
    go(ids)
  }
  const retune = (next: Line, stage: StageId) => {
    stop()
    setView('file')
    setBench({ ...bench, line: next, stage, sent: [], tuned: true })
  }

  const spots = ALL.map((id) => ({ id, spot: spotOf(line, sent, ride, id) }))
  const alone = ride?.ids.length === 1 ? ride : null
  const trip = travel(line, chosen)
  const step = alone ? Math.min(alone.tick, trip.path.length - 1) : 0
  const stage = alone ? trip.path[step]! : bench.stage
  const done = !ride && sent.includes(chosen)

  const lampOf = (id: StageId): Lamp => {
    if (!line.on[id]) return 'off'
    if (spots.some(({ spot }) => spot.at === 'belt' && spot.stage === id)) return 'busy'
    const walked = alone ? trip.path.slice(0, alone.tick) : done ? trip.path : []
    const log = walked.includes(id) && logOf(trip, id, system)
    return log ? (log.ok ? 'ok' : 'stop') : 'idle'
  }

  const hint = advice(line, sent, chosen)
  const broken = travel(line, 'mug').end === 'no-image'
  const passed = trip.path.slice(0, step + 1).reduce((sum, id) => sum + STAGES[id].seconds, 0)
  const [title, text] = alone
    ? [`Едет «${changeById(chosen).name}».`, `${STAGES[stage].name}, прошло ${duration(passed)}.`]
    : ride
      ? ['Едет вся стопка.', 'Смотри, где останется каждая правка.']
      : done
        ? [verdict(trip), hint]
        : broken
          ? ['Эта лента никого не довезёт.', hint]
          : bench.tuned
            ? ['Лента поменялась, правки вернулись в стопку.', 'Отправь их ещё раз.']
            : ['Сейчас лента только собирает образ и везёт его в прод.', 'Проверок нет. Отправь правку и посмотри, где она окажется.']

  return (
    <div className="space-y-3">
      <Goals
        goals={[
          {
            id: 'pipeline-catch',
            ask: 'Собери ленту, где хорошая правка доезжает, а плохие нет. Медленную не поймает никто.',
            reached: !ride && goalReached(line, sent),
            won: 'Пять ошибок остались на ленте. Медленную выдаст только график после выкатки.',
          },
        ]}
      />

      <section aria-labelledby="stack-title">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="stack-title" className="text-[17px] font-semibold">
            Стопка правок Ильи
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button look="ghost" className="px-3" onClick={() => (stop(), setBench(start()))}>
              <RotateCcw aria-hidden className="size-4" />
              Сначала
            </Button>
            {ride ? (
              <Button className="w-44" onClick={() => (stop(), arrive(ride.ids))}>
                <FastForward aria-hidden className="size-4" />К итогу
              </Button>
            ) : (
              <Button className="w-44" onClick={() => send(ALL)}>
                <Layers aria-hidden className="size-4" />
                Отправить все
              </Button>
            )}
            <Button look="primary" disabled={ride !== null} onClick={() => send([chosen])}>
              <Send aria-hidden className="size-4" />
              Отправить эту
            </Button>
          </div>
        </div>
        <Stack line={line} spots={spots} chosen={chosen} onChoose={choose} />
      </section>

      <div ref={belt} className="scroll-my-3">
        <Panel aria-label="Лента" className="px-4 pt-3 pb-4">
          <p role="status" className="mb-2 min-h-11 text-[15px] leading-[22px]">
            <b className="font-semibold">{title}</b> {text}
          </p>
          <Belt line={line} stage={stage} chosen={chosen} spots={spots} lampOf={lampOf} onChoose={choose} onStage={(id) => setBench({ ...bench, stage: id })} onToggle={(id) => retune(toggle(line, id), id)} onMove={(id, by) => retune(move(line, id, by), id)} />
          <Totals line={line} sent={ride ? [] : sent} />
        </Panel>
      </div>

      <div>
        <Segmented label="Что показать" options={[...VIEWS]} value={view} onChange={setView} className="mb-2 min-[1280px]:hidden" />
        <div className="grid items-start gap-4 min-[1280px]:grid-cols-2">
          <Journal line={line} change={chosen} state={alone ? 'ride' : done ? 'done' : 'stack'} stage={stage} system={system} className={cx(view !== 'journal' && 'max-[1279px]:hidden')} />
          <FileView line={line} stage={stage} system={system} onSystem={setSystem} onStage={(id) => setBench({ ...bench, stage: id })} className={cx(view !== 'file' && 'max-[1279px]:hidden')} />
        </div>
      </div>
      <p className="max-w-[80ch] px-1 text-[15px] text-ink-2">Минуты этапов и цена ошибок здесь учебные, у каждой команды они свои. Порядок настоящий: секунды у линтера, минуты у тестов, часы и дни у ошибки, которую нашли покупатели.</p>
    </div>
  )
}

/** Счёт ленты: чего она стоит Илье и чего стоят ошибки, которые она пропустила. */
function Totals({ line, sent }: { line: Line; sent: ChangeId[] }) {
  const { reached, flawed, hours, answer, road } = score(line, sent)
  const items = [
    { label: 'Плохих у покупателей', value: flawed ? `${reached} из ${flawed}` : '—', tone: reached > 0 && 'text-bad' },
    { label: 'Разгребать команде', value: flawed ? `${hours} ч` : '—', tone: hours > 0 && 'text-bad' },
    { label: 'Об ошибке Илья узнаёт', value: answer === null ? (reached > 0 ? 'от покупателей' : '—') : `через ${duration(answer)}`, tone: answer === null && reached > 0 && 'text-bad' },
    { label: 'Хорошая правка едет', value: road === null ? 'не доедет' : duration(road), tone: road === null && 'text-bad' },
  ]
  return (
    <dl aria-label="Счёт" className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-line pt-3 min-[700px]:grid-cols-4">
      {items.map(({ label, value, tone }) => (
        <div key={label} className="flex flex-col justify-end">
          <dt className="text-[14px] leading-tight text-ink-2">{label}</dt>
          <dd className={cx('text-[17px] leading-snug font-semibold whitespace-nowrap tabular-nums sm:text-[19px]', tone)}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
