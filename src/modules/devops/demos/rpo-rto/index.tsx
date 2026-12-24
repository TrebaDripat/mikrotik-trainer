import { useState } from 'react'
import { Check, X, Zap } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Segmented } from '@/shared/ui'
import { Slider } from '../alert-threshold/Slider'
import { BACK, clock, copiesOf, CRASHES, EVERY, outcomeOf, PROMISE, spanText, SPAN, told, type EveryId, type Outcome } from './logic'

const HOURS = [0, 8, 16, 24, 32].map((hour) => hour * 60)
const at = (minute: number) => `${(minute / SPAN) * 100}%`
/** Половина бегунка: на столько его середина не доходит до краёв ползунка. */
const THUMB = 8
const SLIDE = 'transition-[left,width] duration-500 motion-reduce:transition-none'

/** Полтора дня магазина: что сохранено в копии, что пропало и сколько лежали. */
function Timeline({ every, crash, now }: { every: EveryId; crash: number; now: Outcome }) {
  const parts = [
    { id: 'saved', from: 0, to: now.copy, look: 'bg-ok-soft', text: 'есть в копии' },
    { id: 'lost', from: now.copy, to: crash, look: 'bg-bad text-white', text: 'пропало' },
    { id: 'down', from: crash, to: crash + now.down, look: 'bg-ink text-white', text: 'лежим' },
    { id: 'up', from: crash + now.down, to: SPAN, look: 'bg-ok-soft', text: 'снова работает' },
  ]
  return (
    <div aria-hidden>
      {/* На телефоне подпись стоит строкой выше: рядом с последней копией её значок сошёл бы за ещё одну. */}
      <div className="relative h-11 min-[560px]:h-6">
        <span className="absolute top-0 right-0 flex items-center gap-1.5 text-sm text-ink-2">
          <span className="h-3 w-1.5 rounded-sm bg-guest" />
          копия базы
        </span>
        {every === 'stream' ? (
          <span className={cx('absolute bottom-1 left-0 h-1.5 rounded-full bg-guest', SLIDE)} style={{ width: at(crash) }} />
        ) : (
          copiesOf(every, crash).map((minute) => <span key={minute} className="absolute bottom-0.5 h-3 w-1.5 rounded-sm bg-guest" style={{ left: at(minute) }} />)
        )}
      </div>
      <div className="relative h-12 overflow-hidden rounded-lg ring-1 ring-line ring-inset">
        {parts.map(({ id, from, to, look, text }) => (
          <span key={id} className={cx('absolute inset-y-0 grid place-items-center overflow-hidden text-sm font-medium whitespace-nowrap', SLIDE, look)} style={{ left: at(from), width: at(to - from) }}>
            {/* В узкую полоску слово не помещается: его значение стоит ниже, в числах. */}
            {(to - from) / SPAN > 0.24 && text}
          </span>
        ))}
      </div>
      <div className="relative h-6">
        <span className={cx('absolute -top-1 grid size-6 -translate-x-1/2 place-items-center rounded-full border-2 border-paper bg-bad text-white', SLIDE)} style={{ left: at(crash) }}>
          <Zap className="size-3.5" strokeWidth={2.5} />
        </span>
      </div>
    </div>
  )
}

function Result({ title, value, note, promise, kept }: { title: string; value: string; note: string; promise: string; kept: boolean }) {
  const Icon = kept ? Check : X
  return (
    <div>
      <dt className="text-[15px] font-medium">{title}</dt>
      <dd className={cx('text-2xl leading-tight font-semibold tabular-nums', !kept && 'text-bad')}>{value}</dd>
      <dd className="text-[15px] text-ink-2">{note}</dd>
      <dd className="mt-1 flex items-start gap-1.5 text-[15px]">
        <Icon aria-hidden className={cx('mt-0.5 size-4.5 shrink-0', kept ? 'text-ok' : 'text-bad')} strokeWidth={2.5} />
        <span>
          {promise}: {kept ? 'обещание держим' : 'обещание нарушено'}
        </span>
      </dd>
    </div>
  )
}

const count = (orders: number) => orders.toLocaleString('ru-RU')

/** Ученик выбирает частоту копий, роняет базу в любой час и видит, сколько заказов пропало и сколько магазин лежал. */
export default function RpoRto() {
  const [every, setEvery] = useState<EveryId>('day')
  const [crash, setCrash] = useState(870)
  const [back, setBack] = useState(60)
  const now = outcomeOf(every, crash, back)
  const [first, last] = [CRASHES[0]!, CRASHES.at(-1)!]

  return (
    <div className="space-y-4">
      <div className="grid items-end gap-x-8 gap-y-3 min-[800px]:grid-cols-[auto_minmax(0,1fr)]">
        <div className="text-[15px]">
          <p className="mb-1 font-medium">Копия базы</p>
          <Segmented label="Как часто делают копию базы" options={EVERY.map(({ id, label }) => ({ value: id as EveryId, label }))} value={every} onChange={setEvery} />
        </div>
        <Slider label="Сколько поднимаемся" steps={BACK} value={back} text={spanText(back)} onChange={setBack} />
      </div>

      <div>
        <Timeline every={every} crash={crash} now={now} />
        <div className="relative -mt-1 h-5 text-sm text-ink-2 tabular-nums" aria-hidden>
          {HOURS.map((minute, index) => (
            <span key={minute} className={cx('absolute', index === 0 ? '' : index === HOURS.length - 1 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: at(minute) }}>
              {clock(minute)}
            </span>
          ))}
        </div>
        <label className="mt-2 block text-[15px]">
          <span className="font-medium">
            База упала в <b className="font-semibold tabular-nums">{clock(crash)}</b>
          </span>
          <input
            type="range"
            min={0}
            max={CRASHES.length - 1}
            value={CRASHES.indexOf(crash)}
            aria-valuetext={clock(crash)}
            onChange={(event) => setCrash(CRASHES[Number(event.target.value)]!)}
            className="block h-9 cursor-pointer accent-ink"
            // Бегунок ходит прямо под отметкой аварии на ленте.
            style={{ marginLeft: `calc(${at(first)} - ${THUMB}px)`, width: `calc(${at(last - first)} + ${2 * THUMB}px)` }}
          />
        </label>
      </div>

      <dl className="grid gap-x-8 gap-y-3 min-[560px]:grid-cols-2">
        <Result title="Пропало" value={spanText(now.lost)} note={`до ${count(now.lostOrders)} оформленных заказов`} promise={`RPO ${spanText(PROMISE.lose)}`} kept={now.lost <= PROMISE.lose} />
        <Result title="Лежали" value={spanText(now.down)} note={`не приняли до ${count(now.missedOrders)} новых`} promise={`RTO ${spanText(PROMISE.lie)}`} kept={now.down <= PROMISE.lie} />
      </dl>
      <p role="status" className="min-h-[3.2em] max-w-[72ch] text-[16px]">
        {told(now)}
      </p>
    </div>
  )
}
