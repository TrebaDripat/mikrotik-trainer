import { useState } from 'react'
import { motion } from 'framer-motion'
import { Bot, TriangleAlert, User } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Button, Segmented } from '@/shared/ui'
import { FOR_ROBOT, LONGEST, span, told, trip, type Row, type StepId } from './logic'

const part = (minutes: number) => `${(minutes / LONGEST) * 100}%`
const MOVE = { duration: 0.45, ease: 'easeOut' } as const

/** Участок дороги: светлое - правка лежит, тёмное - над ней работают. Шкала общая, поэтому видно, как всё съезжает влево. */
function Track({ row }: { row: Row }) {
  const { wait, work } = row.way
  return (
    <span aria-hidden className="relative block h-4 overflow-hidden rounded bg-sunken ring-1 ring-line ring-inset">
      <motion.span className="absolute inset-y-0 min-w-0 bg-steel" initial={false} animate={{ left: part(row.start), width: part(wait) }} transition={MOVE} />
      <motion.span className="absolute inset-y-0 min-w-1 bg-ink" initial={false} animate={{ left: part(row.start + wait), width: part(work) }} transition={MOVE} />
    </span>
  )
}

const WHO = [
  { value: 'hand', label: <><User aria-hidden className="size-4" />Человек</> },
  { value: 'robot', label: <><Bot aria-hidden className="size-4" />Робот</> },
] as const

/** Пять шагов от правки до покупателя: отдай любой роботу и смотри, куда девается время и где остаётся место для ошибки. */
export default function ReleaseLine() {
  const [robots, setRobots] = useState<readonly StepId[]>([])
  const { rows, total, work, acts, risky } = trip(robots)
  const give = (id: StepId, robot: boolean) => setRobots(robot ? [...robots, id] : robots.filter((other) => other !== id))
  const facts = [
    ['От ноутбука до покупателя', span(total)],
    ['Из них работали', span(work)],
    ['Действий руками, где можно ошибиться', String(acts)],
  ] as const

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="flex gap-2">
          <Button size="sm" className="min-h-9" look={robots.length === 0 ? 'primary' : 'secondary'} aria-pressed={robots.length === 0} onClick={() => setRobots([])}>
            Всё руками
          </Button>
          <Button size="sm" className="min-h-9" look={robots.length === FOR_ROBOT.length ? 'primary' : 'secondary'} aria-pressed={robots.length === FOR_ROBOT.length} onClick={() => setRobots(FOR_ROBOT)}>
            Всё роботом
          </Button>
        </span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-5 rounded-sm bg-steel" />
            лежит и ждёт
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-5 rounded-sm bg-ink" />
            работают
          </span>
          <span>Минуты для примера, у всех они свои.</span>
        </span>
      </div>

      <ol className="divide-y divide-line border-y border-line">
        {rows.map((row) => {
          const danger = row.id === risky
          return (
            <li key={row.id} className="grid items-center gap-x-5 gap-y-1.5 py-1.5 max-[719px]:py-2.5 min-[720px]:grid-cols-[318px_minmax(0,1fr)]">
              <div className="flex min-h-11 items-center justify-between gap-2">
                <span className="text-[15px] font-semibold">{row.name}</span>
                {row.robot ? (
                  <Segmented label={`${row.name}: кто делает`} options={[...WHO]} value={row.byRobot ? 'robot' : 'hand'} onChange={(who) => give(row.id, who === 'robot')} />
                ) : (
                  <span className="flex items-center gap-2 px-4 text-[15px] text-ink-2">
                    <User aria-hidden className="size-4" />
                    только человек
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <Track row={row} />
                <p className="mt-1 flex justify-between gap-3 text-[14px] leading-snug text-ink-2">
                  <span>{row.way.text}</span>
                  <span className="shrink-0 font-medium text-ink tabular-nums">{span(row.way.wait + row.way.work)}</span>
                </p>
                {danger && (
                  <p className="flex gap-1.5 text-[14px] leading-snug font-medium text-bad">
                    <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {row.acts} {plural(row.acts, 'действие', 'действия', 'действий')} руками, тут и ошибаются: {row.slip}
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      <dl className="grid gap-x-6 gap-y-1 min-[560px]:grid-cols-[1fr_1fr_auto]">
        {facts.map(([name, value], index) => (
          <div key={name} className="flex items-baseline justify-between gap-3 min-[560px]:block">
            <dt className="text-[14px] text-ink-2">{name}</dt>
            <dd className={cx('text-[19px] font-semibold whitespace-nowrap tabular-nums', index === 0 && total < LONGEST / 4 && 'text-ok')}>{value}</dd>
          </div>
        ))}
      </dl>
      <p role="status" className="min-h-[3.2em] max-w-[72ch] text-[16px]">
        {told(robots)}
      </p>
    </div>
  )
}
