import { useState, type ReactNode } from 'react'
import { Check, Phone, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Code } from '@/shared/ui'
import { clock, HOLDS, inTrouble, listen, MINUTES, minutes, NIGHT, reportOf, runsOf, THRESHOLDS, told, TOP, TROUBLES } from './logic'
import { Slider } from './Slider'

const LINE = NIGHT.map((value, minute) => `${minute},${TOP - value}`).join(' ')
const HOURS = [0, 60, 120, 180, 239]
const across = (minute: number) => `${(minute / (MINUTES - 1)) * 100}%`

/** Доля ошибок за ночь. Сиреневым отмечено время, когда покупателям и правда плохо: правило этого не знает. */
function Chart({ threshold }: { threshold: number }) {
  return (
    <div className="relative ml-12 h-36 border-b border-l border-line">
      <svg aria-hidden viewBox={`0 0 ${MINUTES - 1} ${TOP}`} preserveAspectRatio="none" className="absolute inset-0 size-full">
        {TROUBLES.map(({ from, to }) => (
          <rect key={from} x={from} width={to - from} y="0" height={TOP} className="fill-wan-soft" />
        ))}
        {NIGHT.map((value, minute) => value > threshold && <rect key={minute} x={minute - 0.5} width="1" y={TOP - value} height={value - threshold} className="fill-bad/15" />)}
        <polyline points={LINE} fill="none" className="stroke-ink" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <line x1="0" x2={MINUTES - 1} y1={TOP - threshold} y2={TOP - threshold} className="stroke-bad" strokeWidth="2" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
      </svg>
      {threshold < TOP && <span className="absolute top-0 right-full mr-2 text-sm whitespace-nowrap text-ink-2">{TOP} %</span>}
      <span className="absolute right-full mr-2 translate-y-1/2 text-sm font-semibold whitespace-nowrap text-bad" style={{ bottom: `${(threshold / TOP) * 100}%` }}>
        {threshold} %
      </span>
    </div>
  )
}

/** Под графиком: где правило ждёт выдержку, где горит и когда позвонил телефон. */
function Calls({ threshold, hold }: { threshold: number; hold: number }) {
  const { states, calls } = listen(threshold, hold)
  return (
    <div aria-hidden className="ml-12">
      <div className="relative h-3 overflow-hidden rounded-sm bg-sunken ring-1 ring-line ring-inset">
        {runsOf(states).map(
          ({ state, from, length }) => state !== 'quiet' && <span key={from} className={cx('absolute inset-y-0', state === 'firing' ? 'bg-bad' : 'bg-bad/35')} style={{ left: `${(from / MINUTES) * 100}%`, width: `${(length / MINUTES) * 100}%` }} />,
        )}
      </div>
      <div className="relative mt-1 h-6">
        {calls.map((minute) => (
          <span key={minute} className="absolute top-0 -translate-x-1/2" style={{ left: across(minute) }}>
            <CallMark real={inTrouble(minute)} />
          </span>
        ))}
      </div>
      <div className="relative h-5 text-sm text-ink-2 tabular-nums">
        {HOURS.map((minute, index) => (
          <span key={minute} className={cx('absolute', index === 0 ? '' : index === HOURS.length - 1 ? '-translate-x-full' : '-translate-x-1/2')} style={{ left: across(minute) }}>
            {clock(Math.round(minute / 60) * 60)}
          </span>
        ))}
      </div>
    </div>
  )
}

const CallMark = ({ real }: { real: boolean }) => (
  <span className={cx('grid size-5.5 place-items-center rounded-full border-2', real ? 'border-ok bg-ok text-white' : 'border-bad bg-paper text-bad')}>{real ? <Phone className="size-3" strokeWidth={3} /> : <X className="size-3.5" strokeWidth={3} />}</span>
)

const Key = ({ mark, text }: { mark: ReactNode; text: string }) => (
  <li className="flex items-center gap-2">
    {mark}
    {text}
  </li>
)

/** Ночь дежурного: ученик двигает порог и выдержку и видит, кого разбудили зря и какую беду проспали. */
export default function AlertThreshold() {
  const [threshold, setThreshold] = useState(1)
  const [hold, setHold] = useState(0)
  const report = reportOf(listen(threshold, hold).calls)
  const { inVain, late } = report

  return (
    <div className="space-y-3">
      <div className="grid gap-x-8 gap-y-1 min-[560px]:grid-cols-2">
        <Slider label="Порог ошибок" steps={THRESHOLDS} value={threshold} text={`${threshold} %`} onChange={setThreshold} />
        <Slider label="Выдержка" steps={HOLDS} value={hold} text={hold === 0 ? 'не ждать' : minutes(hold)} onChange={setHold} />
      </div>
      <p className="text-[15px] text-ink-2">
        В правиле это <Code>{`> ${threshold / 100}`}</Code> и <Code>{`for: ${hold}m`}</Code>
      </p>

      <div className="space-y-1.5">
        <Chart threshold={threshold} />
        <Calls threshold={threshold} hold={hold} />
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
          <Key mark={<span aria-hidden className="size-4 rounded-sm bg-wan-soft ring-1 ring-wan/40 ring-inset" />} text="покупателям плохо" />
          <Key mark={<span aria-hidden className="h-3 w-5 rounded-sm bg-bad/35" />} text="ждём выдержку" />
          <Key mark={<span aria-hidden className="h-3 w-5 rounded-sm bg-bad" />} text="тревога горит" />
          <Key mark={<CallMark real />} text="звонок по делу" />
          <Key mark={<CallMark real={false} />} text="звонок зря" />
        </ul>
      </div>

      <div className="grid gap-x-8 gap-y-2 border-t border-line pt-3 min-[720px]:grid-cols-2">
        <ul className="space-y-1 text-[16px]">
          <Fact good={inVain === 0}>
            {inVain === 0 ? 'Зря не разбудили ни разу' : `Зря разбудили ${inVain} ${plural(inVain, 'раз', 'раза', 'раз')}`}
          </Fact>
          {TROUBLES.map(({ from, text }, index) => {
            const delay = late[index] ?? null
            return (
              <Fact key={from} good={delay !== null}>
                {clock(from)}, {text}: {delay === null ? 'никто не узнал' : delay === 0 ? 'звонок сразу' : `звонок через ${delay} мин`}
              </Fact>
            )
          })}
        </ul>
        <p role="status" className="min-h-[4.6em] max-w-[68ch] text-[16px]">
          {told(threshold, hold, report)}
        </p>
      </div>
    </div>
  )
}

function Fact({ good, children }: { good: boolean; children: ReactNode }) {
  const Icon = good ? Check : X
  return (
    <li className="flex gap-2.5">
      <Icon aria-hidden className={cx('mt-1 size-4.5 shrink-0', good ? 'text-ok' : 'text-bad')} strokeWidth={2.5} />
      <span>{children}</span>
    </li>
  )
}
