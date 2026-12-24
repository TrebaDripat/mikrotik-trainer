import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Laptop, Mail, Monitor, Router, Send, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { AddressChip, Button, Segmented } from '@/shared/ui'
import { explain, NODES, ping, type From, type Leg, type Routes } from './logic'

const ICONS = [Laptop, Router, Router, Monitor]
/** Сколько пакет идёт от узла до узла, секунды. */
const HOP = 0.35
/** Середина колонки узла: колонок четыре. */
const at = (node: number) => `${node * 25 + 12.5}%`
const hops = (leg: Leg) => Math.abs(leg.to - leg.from)

/** Одна дорога: полоса под узлами, пройденная часть закрашена, на месте потери крест. */
function Lane({ title, leg, delay, empty }: { title: string; leg: Leg | null; delay: number; empty: string }) {
  const still = useReducedMotion()
  const time = still ? 0 : leg ? hops(leg) * HOP : 0
  const wait = still ? 0 : delay
  return (
    <div className="relative">
      <p className="text-[15px] font-medium min-[620px]:absolute min-[620px]:top-1.5">{title}</p>
      {leg ? (
        <div aria-hidden className="relative h-9">
          <span className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-line" style={{ left: at(0), right: at(0) }} />
          <motion.span
            className={cx('absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full', leg.lost ? 'bg-bad' : 'bg-ok')}
            style={{ left: at(Math.min(leg.from, leg.to)), width: `${hops(leg) * 25}%`, originX: leg.from < leg.to ? 0 : 1 }}
            initial={{ scaleX: still ? 1 : 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: wait, duration: time, ease: 'linear' }}
          />
          <motion.span
            className={cx('absolute top-1/2 -mt-3.5 -ml-3.5 grid size-7 place-items-center rounded-md text-white ring-2 ring-paper', leg.lost ? 'bg-bad' : 'bg-ok')}
            initial={{ left: at(still ? leg.to : leg.from), opacity: still ? 1 : 0 }}
            animate={{ left: at(leg.to), opacity: 1 }}
            transition={{ left: { delay: wait, duration: time, ease: 'linear' }, opacity: { delay: wait, duration: 0.05 } }}
          >
            {leg.lost ? <X className="size-4.5" strokeWidth={3} /> : <Mail className="size-4" />}
          </motion.span>
        </div>
      ) : (
        <p className="flex h-9 items-center text-[15px] text-ink-2 min-[620px]:pl-[12.5%]">{empty}</p>
      )}
    </div>
  )
}

/** Два офиса и линия между ними: ученик ставит маршруты и видит, где пропадает ping. */
export default function TwoOffices() {
  const [from, setFrom] = useState<From>('first')
  const [routes, setRoutes] = useState<Routes>({ first: true, second: false })
  const [run, setRun] = useState(0)
  const result = ping(from, routes)
  const ok = result.back !== null && !result.back.lost
  // Любая перемена - это новый ping: полосы монтируются заново и проигрываются с начала.
  const key = `${from}-${routes.first}-${routes.second}-${run}`

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 text-[15px]">
        <div>
          <p className="mb-1 font-medium">Откуда ping</p>
          <Segmented
            label="Откуда ping"
            options={[
              { value: 'first', label: 'Из первого офиса' },
              { value: 'second', label: 'Из второго' },
            ]}
            value={from}
            onChange={setFrom}
          />
        </div>
        <Button look="primary" onClick={() => setRun(run + 1)}>
          <Send aria-hidden className="size-4" />
          Отправить ещё раз
        </Button>
      </div>

      <div>
        <div className="grid grid-cols-2 text-center text-[14px] text-ink-2">
          <p>
            Первый офис <span className="block font-mono text-ink min-[620px]:inline">192.168.88.0/24</span>
          </p>
          <p>
            Второй офис <span className="block font-mono text-ink min-[620px]:inline">192.168.99.0/24</span>
          </p>
        </div>
        <ul className="relative mt-2 grid grid-cols-4">
          <li aria-hidden className="absolute top-6 h-0.5 bg-steel" style={{ left: at(0), right: at(0) }} />
          {NODES.map((node, index) => {
            const Icon = ICONS[index]!
            return (
              <li key={node.name} className="relative min-w-0 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-lg border border-ink-3 bg-paper">
                  <Icon aria-hidden className="size-6" strokeWidth={1.75} />
                </span>
                <p className="mt-1 text-[14px] font-medium min-[620px]:text-[15px]">{node.name}</p>
                <p className="mt-0.5 hidden text-[14px] min-[620px]:block">
                  <AddressChip ip={node.address} />
                </p>
              </li>
            )
          })}
        </ul>
        <p className="mt-1.5 text-center text-[14px] text-ink-2">
          Линия между роутерами <span className="font-mono text-ink">10.0.0.0/30</span>: слева <span className="font-mono text-ink">10.0.0.1</span>, справа <span className="font-mono text-ink">10.0.0.2</span>
        </p>
      </div>

      <div key={key} className="space-y-1">
        <Lane title="Запрос" leg={result.there} delay={0} empty="" />
        <Lane title="Ответ" leg={result.back} delay={hops(result.there) * HOP + 0.1} empty="Ответа нет: запрос не дошёл." />
      </div>

      <fieldset className="grid gap-2 text-[15px] min-[620px]:grid-cols-2">
        <legend className="mb-1 font-medium">Маршруты, вписанные руками</legend>
        {(
          [
            { id: 'first', who: 'Роутер 1', dst: '192.168.99.0/24', gateway: '10.0.0.2' },
            { id: 'second', who: 'Роутер 2', dst: '192.168.88.0/24', gateway: '10.0.0.1' },
          ] as const
        ).map((route) => (
          <label key={route.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line px-3 py-2 transition-colors duration-150 hover:bg-sunken has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink">
            <input type="checkbox" checked={routes[route.id]} onChange={() => setRoutes({ ...routes, [route.id]: !routes[route.id] })} className="mt-0.5 size-5 shrink-0 cursor-pointer accent-ink" />
            <span>
              <b className="font-semibold">{route.who}</b>: в <span className="font-mono text-[14px]">{route.dst}</span> через <span className="font-mono text-[14px]">{route.gateway}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        <b className={cx('font-semibold', ok ? 'text-ok' : 'text-bad')}>{ok ? 'Ответ пришёл.' : 'Ответа нет.'}</b> {explain(result)}
      </p>
    </div>
  )
}
