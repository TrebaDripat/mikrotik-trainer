import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Globe, Router, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Segmented } from '@/shared/ui'
import { outcome, type Fault, type Outcome, type Watch } from './logic'

const FAULTS: { value: Fault; label: string }[] = [
  { value: 'none', label: 'Всё цело' },
  { value: 'cable', label: 'Оборвать кабель' },
  { value: 'gateway', label: 'Шлюз замолчал' },
  { value: 'beyond', label: 'Шлюз отвечает, интернета нет' },
]

function told(fault: Fault, { route, lostAt }: Outcome): string {
  if (fault === 'none') return 'Оба маршрута целы. Роутер берёт тот, у которого Distance меньше, второй ждёт.'
  if (fault === 'cable') return 'Линк пропал, и роутер увидел это сам: маршрут через первого выключился, работает запасной. Проверки тут не понадобились.'
  if (lostAt === 'gateway') return 'Кабель цел, лампочка горит, поэтому маршрут считается живым. Пакеты уходят к шлюзу, который молчит. Второй провайдер стоит без дела.'
  if (lostAt === 'beyond') return 'Пакеты доходят до шлюза и пропадают дальше. Шлюз отвечает, поэтому маршрут считается живым, и Check Gateway тут не поможет: дальше шлюза он не смотрит.'
  return `${fault === 'gateway' ? 'Шлюз не ответил на несколько проверок подряд' : 'Дальний адрес перестал отвечать, хотя шлюз на месте'}, и маршрут через первого выключился. Трафик идёт через маршрут с Distance ${route}.`
}

/** Участок кабеля. Точка едет слоем во всю ширину, поэтому хватает transform. */
function Wire({ busy, cut, second }: { busy: boolean; cut: boolean; second?: boolean }) {
  const still = useReducedMotion()
  return (
    <span className="relative min-w-4 flex-1 self-center overflow-x-clip py-2.5">
      <span aria-hidden className={cx('block rounded-full', cut ? 'h-0 border-t-2 border-dashed border-bad' : busy ? 'h-2 bg-wan' : 'h-1 bg-steel')} />
      {busy && !still && (
        <motion.span aria-hidden className="absolute inset-0" initial={{ x: '0%' }} animate={{ x: '100%' }} transition={{ duration: 0.7, delay: second ? 0.7 : 0, repeat: Infinity, repeatDelay: 1.1, ease: 'linear' }}>
          <span className="absolute top-1/2 left-0 size-3 -translate-y-1/2 rounded-full border-2 border-wan bg-paper" />
        </motion.span>
      )}
      {cut && <X aria-hidden className="absolute top-1/2 left-1/2 size-5 -translate-1/2 rounded-full bg-paper text-bad" strokeWidth={3} />}
    </span>
  )
}

function Provider({ number, fault, result }: { number: 1 | 2; fault: Fault; result: Outcome }) {
  const active = result.route === number
  const down = number === 1 ? fault : 'none'
  const state = active ? (result.lostAt ? 'трафик здесь, но пропадает' : 'трафик идёт здесь') : down === 'none' ? 'ждёт' : 'выключен'
  return (
    <div className="flex">
      <Wire busy={active} cut={down === 'cable'} />
      <div className={cx('w-32 shrink-0 rounded-lg border px-2 py-2 text-center text-[14px] sm:w-44', active ? (result.lostAt ? 'border-bad bg-bad-soft' : 'border-wan bg-wan-soft') : 'border-line bg-paper')}>
        <p className="font-semibold">{number === 1 ? 'Первый' : 'Второй'}</p>
        <p>Distance {number}</p>
        <p className={cx('mt-0.5 leading-snug', result.lostAt && active ? 'font-medium text-bad' : 'text-ink-2')}>{state}</p>
      </div>
      <Wire second busy={active && !result.lostAt} cut={down === 'beyond'} />
    </div>
  )
}

/** Роутер и два провайдера: ученик ломает первого и смотрит, заметит ли это роутер. */
export default function Failover() {
  const [fault, setFault] = useState<Fault>('gateway')
  const [watch, setWatch] = useState<Watch>({ checkGateway: false, checkFar: false })
  const result = outcome(fault, watch)
  const checks: { key: keyof Watch; label: string }[] = [
    { key: 'checkGateway', label: 'Check Gateway: спрашивать шлюз' },
    { key: 'checkFar', label: 'Спрашивать адрес дальше шлюза' },
  ]

  return (
    <div className="space-y-3">
      <div className="text-[15px]">
        <p className="mb-1 font-medium">Что случилось у первого провайдера</p>
        <Segmented label="Что случилось у первого провайдера" options={FAULTS} value={fault} onChange={setFault} />
      </div>
      <fieldset className="flex flex-wrap gap-x-6 text-[15px]">
        <legend className="sr-only">Что проверяет роутер</legend>
        {checks.map(({ key, label }) => (
          <label key={key} className="flex min-h-9 cursor-pointer items-center gap-2.5 font-medium">
            <input type="checkbox" className="size-4.5 accent-ink" checked={watch[key]} onChange={(event) => setWatch({ ...watch, [key]: event.target.checked })} />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="flex items-stretch">
        <div className="grid w-15 shrink-0 place-content-center justify-items-center rounded-lg bg-ink text-white sm:w-24">
          <Router aria-hidden className="size-7" strokeWidth={1.75} />
          <span className="mt-1 text-[14px] font-medium">Роутер</span>
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <Provider number={1} fault={fault} result={result} />
          <Provider number={2} fault={fault} result={result} />
        </div>
        <div className={cx('grid w-17 shrink-0 place-content-center justify-items-center rounded-lg border sm:w-28', result.lostAt ? 'border-bad bg-bad-soft text-bad' : 'border-ok bg-ok-soft text-ok')}>
          <Globe aria-hidden className="size-7" strokeWidth={1.75} />
          <span className="mt-1 text-center text-[13px] leading-tight font-medium sm:text-[14px]">Интернет {result.lostAt ? 'не открылся' : 'есть'}</span>
        </div>
      </div>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {told(fault, result)}
      </p>
    </div>
  )
}
