import { useId, useState } from 'react'
import { motion } from 'framer-motion'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Segmented } from '@/shared/ui'
import { coins, coinsWord, costOf, MAX_DAYS, shareOf, THINGS, topOf, totalOf, verdict, type Evening, type Stand, type ThingId } from './logic'

const EVENINGS: { value: Evening; label: string }[] = [
  { value: 'forget', label: 'забыть' },
  { value: 'stop', label: 'выключить машину' },
  { value: 'destroy', label: 'снести всё' },
]

/** Учебный стенд и счёт за него: ученик включает вещи, решает, чем кончился вечер, и двигает дни. */
export default function CloudBill() {
  const [stand, setStand] = useState<Stand>({ things: ['vm', 'disk', 'address', 'nat', 'balancer'], evening: 'stop', days: 30 })
  const slider = useId()
  const total = totalOf(stand)
  const top = topOf(stand)

  const toggle = (id: ThingId) => setStand({ ...stand, things: stand.things.includes(id) ? stand.things.filter((other) => other !== id) : [...stand.things, id] })

  return (
    <div className="@container space-y-3">
      <div className="grid gap-x-8 gap-y-3 @min-[640px]:grid-cols-[auto_minmax(0,1fr)] @min-[640px]:items-end">
        <div>
          <p className="mb-1 text-[15px] text-ink-2">Вечером перед сном</p>
          <Segmented label="Чем кончился вечер" options={EVENINGS} value={stand.evening} onChange={(evening) => setStand({ ...stand, evening })} />
        </div>
        <div>
          <label htmlFor={slider} className="flex flex-wrap justify-between gap-x-3 text-[15px]">
            <span className="text-ink-2">Сколько не вспоминали о стенде</span>
            <b className="font-semibold tabular-nums">
              {stand.days} {plural(stand.days, 'день', 'дня', 'дней')}
            </b>
          </label>
          <input id={slider} type="range" min={1} max={MAX_DAYS} value={stand.days} onChange={(event) => setStand({ ...stand, days: Number(event.target.value) })} className="h-9 w-full accent-ink" />
        </div>
      </div>

      <ul className="divide-y divide-line border-y border-line" aria-label="Что есть в стенде и сколько это стоит">
        {THINGS.map((thing) => {
          const { id, name, note } = thing
          const present = stand.things.includes(id)
          const cost = costOf(thing, stand)
          const first = top?.id === id && stand.evening !== 'destroy'
          return (
            <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 @min-[640px]:grid-cols-[17rem_minmax(0,1fr)_5.5rem]">
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 py-0.5">
                <input type="checkbox" checked={present} onChange={() => toggle(id)} className="size-5 shrink-0 accent-ink" />
                <span className={cx('text-[15px] leading-tight font-medium', !present && 'text-ink-2')}>
                  {name}
                  <span className="block text-[14px] font-normal text-ink-2">{note}</span>
                </span>
              </label>
              <div aria-hidden className="h-3 overflow-hidden rounded-sm bg-sunken ring-1 ring-line ring-inset @max-[639px]:order-last @max-[639px]:col-span-2 @max-[639px]:mb-2 @max-[639px]:h-2">
                <motion.div className={cx('h-full origin-left rounded-sm', first ? 'bg-bad' : 'bg-ink-3')} initial={false} animate={{ scaleX: shareOf(thing, stand) }} transition={{ duration: 0.3 }} />
              </div>
              <p className={cx('text-right text-[15px] tabular-nums', first ? 'font-semibold text-bad' : !present && 'text-ink-3')}>
                {present ? coins(cost) : '—'}
                {first && <span className="block text-[13px] leading-tight font-medium">больше всех</span>}
              </p>
            </li>
          )
        })}
      </ul>

      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <p className="text-[14px] text-ink-2">Монета условная: сутки самой маленькой машины. Соотношения примерные, как у AWS.</p>
        <p className="ml-auto text-[17px] font-semibold tabular-nums">
          Итого {coins(total)} {coinsWord(total)}
        </p>
      </div>
      <p role="status" className="min-h-[3.3em] max-w-[68ch] text-[16px]">
        {/* Дефис без переноса: «NAT-шлюз» не должен рваться на краю строки. */}
        {verdict(stand).replaceAll('-', '\u2011')}
      </p>
    </div>
  )
}
