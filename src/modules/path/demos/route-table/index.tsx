import { useId, useState } from 'react'
import { motion } from 'framer-motion'
import { Check } from 'lucide-react'
import { parseIp } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { cx } from '@/shared/cx'
import { Segmented } from '@/shared/ui'
import { choose, explain, ROUTES, type RouteId } from './logic'

const EXAMPLES = [
  { value: '192.168.99.20', label: 'Второй офис' },
  { value: PLAN.siteAddress, label: 'Сайт' },
  { value: PLAN.cameraAddress, label: 'Камера' },
  { value: '192.168.50.7', label: 'Склад' },
]

const COLUMNS = 'min-[640px]:grid-cols-[2.25rem_minmax(0,2.2fr)_minmax(0,1fr)_4.5rem_8rem]'

/** Таблица маршрутов: ученик меняет адрес и выключает строки, а роутер выбирает. */
export default function RouteTable() {
  const id = useId()
  const [text, setText] = useState(EXAMPLES[0]!.value)
  const [ip, setIp] = useState(EXAMPLES[0]!.value)
  const [off, setOff] = useState<RouteId[]>([])
  const wrong = parseIp(text) === null
  const choice = choose(ip, off)

  const type = (next: string) => {
    setText(next)
    if (parseIp(next) !== null) setIp(next.trim())
  }
  const toggle = (route: RouteId) => setOff(off.includes(route) ? off.filter((item) => item !== route) : [...off, route])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 text-[15px]">
        <div>
          <p className="mb-1 font-medium">Куда идёт пакет</p>
          <Segmented label="Куда идёт пакет" options={EXAMPLES} value={text.trim()} onChange={type} />
        </div>
        <div>
          <label htmlFor={id} className="mb-1 block font-medium">
            или впиши адрес
          </label>
          <input
            id={id}
            value={text}
            onChange={(event) => type(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={wrong}
            aria-describedby={wrong ? `${id}-error` : undefined}
            className={cx('h-11 w-44 rounded-lg border bg-paper px-3 font-mono', wrong ? 'border-bad' : 'border-ink-3')}
          />
        </div>
        {wrong && (
          <p id={`${id}-error`} className="w-full text-bad">
            Нужны четыре числа от 0 до 255 через точку. Пока разобран прежний адрес, {ip}.
          </p>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-line">
        <div aria-hidden className={cx('hidden gap-x-3 border-b border-line bg-sunken px-3 py-1.5 text-[14px] text-ink-2 min-[640px]:grid', COLUMNS)}>
          <span className="col-start-2">Dst. Address</span>
          <span>Gateway</span>
          <span>Distance</span>
        </div>
        <ul className="divide-y divide-line">
          {ROUTES.map((route) => {
            const isOff = off.includes(route.id)
            const won = choice.winner?.id === route.id
            const fits = choice.matched.includes(route.id)
            return (
              <li key={route.id}>
                <label
                  className={cx(
                    'grid cursor-pointer grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-2 px-3 min-[640px]:gap-x-3 py-1.5 text-[15px] transition-colors duration-200 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink',
                    COLUMNS,
                    won ? 'bg-ok-soft' : fits ? 'bg-ground' : 'hover:bg-sunken',
                  )}
                >
                  <input type="checkbox" checked={!isOff} onChange={() => toggle(route.id)} className="size-5 cursor-pointer accent-ink" />
                  <span className={cx('min-w-0 min-[640px]:flex min-[640px]:items-baseline min-[640px]:gap-3', isOff && 'text-ink-3')}>
                    <span className={cx('font-mono font-medium', isOff && 'line-through')}>{route.dst}</span>
                    <span className="block text-[14px] leading-snug text-ink-2">{route.note}</span>
                  </span>
                  <span className={cx('font-mono text-[14px] whitespace-nowrap max-[639px]:col-start-2 max-[639px]:row-start-2', isOff && 'text-ink-3')}>
                    <span className="font-sans text-ink-2 min-[640px]:sr-only">через </span>
                    {route.gateway}
                  </span>
                  <span className={cx('font-mono text-[14px] max-[639px]:col-start-3 max-[639px]:row-start-2 max-[639px]:text-right', isOff && 'text-ink-3')}>
                    <span className="font-sans text-ink-2 min-[640px]:sr-only">Distance </span>
                    {route.distance}
                  </span>
                  <span className="text-right text-[14px] max-[639px]:col-start-3 max-[639px]:row-start-1 min-[640px]:text-left">
                    {won ? (
                      <motion.b key={ip} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="inline-flex items-center gap-1 font-semibold text-ok">
                        <Check aria-hidden className="size-4" strokeWidth={2.5} />
                        едет сюда
                      </motion.b>
                    ) : (
                      <span className={fits ? 'font-medium text-ink' : 'text-ink-3'}>{isOff ? 'выключена' : fits ? 'тоже подходит' : 'не подходит'}</span>
                    )}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      </div>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {explain(choice)}
        {choice.winner && off.length === 0 && ' Сними галочку с победителя и посмотри, кто займёт его место.'}
        {off.some((item) => ROUTES.find((route) => route.id === item)?.connected) && ' Сеть рядом пропадает из таблицы, когда выключен её интерфейс.'}
      </p>
      <p className="text-[14px] text-ink-2">Таблица сокращена: сетей самих линий к провайдерам и филиалам здесь нет.</p>
    </div>
  )
}
