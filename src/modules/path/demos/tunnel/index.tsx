import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Building2, Cctv, Lock, Mail, RotateCcw, Router, Smartphone, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { AddressChip, Button, Segmented } from '@/shared/ui'
import { PLACES, seenByIsp, stepsOf, type Envelope, type Mode, type Place } from './logic'

const NODE: Record<Place, { name: string; icon: LucideIcon }> = {
  phone: { name: 'Телефон', icon: Smartphone },
  isp: { name: 'Провайдер', icon: Building2 },
  router: { name: 'Роутер', icon: Router },
  camera: { name: 'Камера', icon: Cctv },
}

function Addresses({ from, to }: Envelope) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
      <span className="whitespace-nowrap">
        от <AddressChip ip={from} />
      </span>
      <span className="whitespace-nowrap">
        кому <AddressChip ip={to} />
      </span>
    </span>
  )
}

/** Пакет в пакете: шаг за шагом от телефона до камеры, с VPN и без него. */
export default function Tunnel() {
  const [mode, setMode] = useState<Mode>('vpn')
  const [index, setIndex] = useState(1)
  const still = useReducedMotion()
  const steps = stepsOf(mode)
  const step = steps[index]!
  const seen = seenByIsp(mode, index)
  const last = index === steps.length - 1
  const move = { duration: still ? 0 : 0.5, ease: 'easeInOut' } as const

  const choose = (next: Mode) => {
    setMode(next)
    setIndex(0)
  }

  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <Segmented
          label="Как идёт пакет"
          options={[
            { value: 'plain', label: 'Без VPN' },
            { value: 'vpn', label: 'Через VPN' },
          ]}
          value={mode}
          onChange={choose}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setIndex(index - 1)} disabled={index === 0}>
            <ArrowLeft aria-hidden className="size-4" />
            Назад
          </Button>
          <Button look="primary" onClick={() => setIndex(last ? 0 : index + 1)}>
            {last ? 'Сначала' : 'Дальше'}
            {last ? <RotateCcw aria-hidden className="size-4" /> : <ArrowRight aria-hidden className="size-4" />}
          </Button>
          <span className="text-[15px] text-ink-2 tabular-nums">
            Шаг {index + 1} из {steps.length}
          </span>
        </div>
      </div>

      <div className="relative pt-9">
        {/* Слой шириной с дорогу между крайними значками: пакет стоит на 0, 1/3, 2/3 и 3/3. */}
        <div aria-hidden className="absolute inset-x-[12.5%] top-0 h-8">
          <motion.span className="absolute top-0 -ml-4" initial={false} animate={{ left: `${(PLACES.indexOf(step.at) / 3) * 100}%` }} transition={move}>
            <span className={cx('grid size-8 place-items-center rounded-md text-white', step.lost ? 'bg-bad' : step.outer ? 'bg-wan' : 'bg-ink')}>
              {step.lost ? <X className="size-5" /> : step.outer ? <Lock className="size-4.5" /> : <Mail className="size-4.5" />}
            </span>
          </motion.span>
        </div>
        <span aria-hidden className={cx('absolute top-[3.95rem] left-[12.5%] h-1 w-1/2 rounded-full', mode === 'vpn' ? 'bg-wan' : 'bg-steel')} />
        <span aria-hidden className="absolute top-[3.95rem] left-[62.5%] h-1 w-1/4 rounded-full bg-lan" />
        <ol className="relative grid grid-cols-4 text-center">
          {PLACES.map((id) => {
            const { name, icon: Icon } = NODE[id]
            const here = step.at === id
            return (
              <li key={id} aria-current={here ? 'step' : undefined}>
                <span className={cx('mx-auto grid size-14 place-items-center rounded-lg border bg-paper', here ? 'border-2 border-ink' : 'border-line')}>
                  <Icon aria-hidden className="size-6" strokeWidth={1.75} />
                </span>
                <span className="mt-1 block text-[14px] font-medium @min-[480px]:text-[15px]">{name}</span>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="grid gap-4 @min-[640px]:grid-cols-2">
        <section aria-label="Пакет" className="min-h-40">
          <h4 className="mb-1.5 text-[15px] font-semibold">Пакет сейчас</h4>
          <div className={cx('rounded-lg border-2 transition-colors duration-200', step.outer ? 'border-wan bg-wan-soft p-3' : 'border-transparent')}>
            {step.outer && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: still ? 0 : 0.3 }} className="mb-2.5">
                <p className="mb-1 text-[14px] font-medium text-wan">Внешний конверт</p>
                <Addresses {...step.outer} />
              </motion.div>
            )}
            <motion.div layout={still ? false : 'position'} transition={{ duration: 0.3 }} className="rounded-md border border-line bg-paper p-2.5">
              <p className="mb-1 flex items-center gap-1.5 text-[14px] font-medium">
                {step.outer && <Lock aria-hidden className="size-4 text-wan" />}
                {step.outer ? 'Внутри, под замком' : 'Конверт'}
              </p>
              <Addresses {...step.inner} />
            </motion.div>
          </div>
        </section>

        <section aria-label="Что видит провайдер">
          <h4 className="mb-1.5 text-[15px] font-semibold">Что видит провайдер</h4>
          {seen ? (
            <dl className="divide-y divide-line border-y border-line text-[15px]">
              {[
                ['От кого', <AddressChip key="from" ip={seen.from} />],
                ['Кому', <AddressChip key="to" ip={seen.to} />],
                ['Внутри', seen.content],
              ].map(([term, value]) => (
                <div key={term as string} className="flex gap-3 py-1.5">
                  <dt className="w-20 shrink-0 text-ink-2">{term}</dt>
                  <dd className="min-w-0">{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-[15px] text-ink-2">Пока ничего: пакет ещё в телефоне.</p>
          )}
        </section>
      </div>

      <p role="status" className="min-h-[3em] max-w-[68ch] text-[16px]">{step.text}</p>
    </div>
  )
}
