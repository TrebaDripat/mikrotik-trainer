import { useState } from 'react'
import { cx } from '@/shared/cx'
import { Segmented } from '@/shared/ui'
import { Slider } from '../alert-threshold/Slider'
import { repliesOf, SLOW_STEPS, statsOf, timeText, told, WAITS, type Stats } from './logic'

type Order = 'came' | 'height'

const NUMBERS: readonly { id: keyof Stats; name: string; means: string }[] = [
  { id: 'average', name: 'Среднее', means: 'сложить и поделить на сто' },
  { id: 'p50', name: 'p50', means: 'пятидесятый по росту' },
  { id: 'p95', name: 'p95', means: 'девяносто пятый' },
  { id: 'p99', name: 'p99', means: 'девяносто девятый' },
]

/** Столбик - один ответ, высота - сколько ждали. Перестраиваются они на глазах, чтобы было видно, что это те же сто человек. */
function Chart({ slow, wait, order, stats }: { slow: number; wait: number; order: Order; stats: Stats }) {
  const top = wait * 1.18
  const up = (time: number) => `${(time / top) * 100}%`
  return (
    <div aria-hidden>
      <div className="relative h-40 border-b border-line">
        {repliesOf(slow, wait).map((reply, index) => (
          <span
            key={index}
            className="absolute bottom-0 left-0 w-[1%] pr-px transition-[height,transform] duration-600 motion-reduce:transition-none"
            style={{ height: up(reply.time), transform: `translateX(${(order === 'height' ? reply.place : index) * 100}%)` }}
          >
            <span className={cx('block size-full rounded-t-[2px]', reply.slow ? 'bg-bad' : 'bg-lan')} />
          </span>
        ))}
        <Level at={up(stats.p99)} className="right-0 border-bad text-bad" label={`p99 ${timeText(stats.p99)}`} />
        <Level at={up(stats.average)} className="left-0 border-dashed border-ink" label={`среднее ${timeText(stats.average)}`} />
      </div>
      <div className="relative h-11 text-sm text-ink-2">
        {order === 'came' ? (
          <p className="flex justify-between pt-1">
            <span>первый ответ</span>
            <span>сотый</span>
          </p>
        ) : (
          <>
            <Place at={49.5} label="50-й" className="top-1.5 -translate-x-1/2" />
            <Place at={94.5} label="95-й" className="top-1.5 -translate-x-full" />
            <Place at={98.5} label="99-й" className="top-6 -translate-x-full" long />
          </>
        )}
      </div>
    </div>
  )
}

/** Линия через весь график с подписью у края. */
const Level = ({ at, label, className }: { at: string; label: string; className: string }) => (
  <div className={cx('absolute inset-x-0 border-t-2 transition-[bottom] duration-600 motion-reduce:transition-none', className)} style={{ bottom: at }}>
    <span className={cx('absolute bottom-0.5 rounded-sm bg-paper/90 px-1 text-sm font-semibold tabular-nums', className.includes('right-0') ? 'right-0' : 'left-0')}>{label}</span>
  </div>
)

/** Чьё это место в строю по росту. */
const Place = ({ at, label, className, long }: { at: number; label: string; className: string; long?: boolean }) => (
  <>
    <span className={cx('absolute top-0 w-px bg-ink-3', long ? 'h-6' : 'h-2')} style={{ left: `${at}%` }} />
    <span className={cx('absolute whitespace-nowrap', className)} style={{ left: `${at}%` }}>
      {label}
    </span>
  </>
)

/** Сто ответов: ученик портит несколько и смотрит, какое число это заметит. */
export default function AverageLie() {
  const [slow, setSlow] = useState(2)
  const [wait, setWait] = useState<number>(4000)
  const [order, setOrder] = useState<Order>('came')
  const stats = statsOf(slow, wait)

  return (
    <div className="space-y-3">
      <div className="grid items-end gap-x-8 gap-y-3 min-[720px]:grid-cols-[minmax(0,1fr)_auto_auto]">
        <Slider label="Медленных ответов" steps={SLOW_STEPS} value={slow} text={`${slow} из ста`} onChange={setSlow} />
        <div className="text-[15px]">
          <p className="mb-1 font-medium">Медленный — это</p>
          <Segmented label="Сколько ждёт медленный ответ" options={WAITS.map((value) => ({ value: String(value), label: timeText(value) }))} value={String(wait)} onChange={(value) => setWait(Number(value))} />
        </div>
        <div className="text-[15px]">
          <p className="mb-1 font-medium">Поставить</p>
          <Segmented
            label="В каком порядке стоят ответы"
            options={[
              { value: 'came' as Order, label: 'как пришли' },
              { value: 'height' as Order, label: 'по росту' },
            ]}
            value={order}
            onChange={setOrder}
          />
        </div>
      </div>

      <Chart slow={slow} wait={wait} order={order} stats={stats} />

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 min-[560px]:grid-cols-4">
        {NUMBERS.map(({ id, name, means }) => (
          <div key={id}>
            <dt className="text-[15px] font-medium">{name}</dt>
            <dd className={cx('text-2xl leading-tight font-semibold tabular-nums', stats[id] >= 1000 && 'text-bad')}>{timeText(stats[id])}</dd>
            <dd className="text-sm text-ink-2">{means}</dd>
          </div>
        ))}
      </dl>
      <p role="status" className="min-h-[4.8em] max-w-[72ch] text-[16px]">
        {told(slow, wait)}
      </p>
    </div>
  )
}
