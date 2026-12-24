import { useState } from 'react'
import { motion } from 'framer-motion'
import { HeartPulse, Server, Split, Wrench, X, Zap } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Button, Rich, Segmented } from '@/shared/ui'
import { CHECK_EVERY, errorsIn, loadOf, serve, SERVERS, told, type Served } from './logic'

const requests = (count: number) => `${count} ${plural(count, 'запрос', 'запроса', 'запросов')}`

/** Покупатели по порядку: цифра говорит, на какой сервер попал. */
function Customers({ served, check }: { served: Served[]; check: boolean }) {
  return (
    <ol className="flex flex-wrap items-center gap-1" aria-label="Покупатели по порядку">
      {served.map(({ server, ok }, index) => (
        <motion.li
          key={index}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, delay: index * 0.03 }}
          aria-label={`Покупатель ${index + 1}: ${server === null ? 'отдать некому' : SERVERS[server]!.name}, ${ok ? 'открылось' : 'ошибка'}`}
          className={cx('relative grid h-8 w-7 place-items-center rounded-md font-mono text-[15px] font-semibold', ok ? 'bg-ok-soft text-ok' : 'bg-bad text-white', check && index === CHECK_EVERY && 'ml-5')}
        >
          {check && index === CHECK_EVERY && (
            <span aria-hidden className="absolute top-1/2 -left-5 -translate-y-1/2 text-ink">
              <HeartPulse className="size-4.5" strokeWidth={2.2} />
            </span>
          )}
          {ok ? server! + 1 : <X aria-hidden className="size-4.5" strokeWidth={3} />}
        </motion.li>
      ))}
    </ol>
  )
}

/** Три сервера за одним входом: ученик ломает любой и включает проверку здоровья. */
export default function Balancer() {
  const [sick, setSick] = useState<readonly boolean[]>([false, true, false])
  const [check, setCheck] = useState(false)
  const served = serve({ sick, check })
  const errors = errorsIn(served)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-[15px] font-medium">Проверка здоровья</p>
          <Segmented
            label="Проверка здоровья"
            options={[
              { value: 'off', label: 'выключена' },
              { value: 'on', label: `раз в ${CHECK_EVERY} секунд` },
            ]}
            value={check ? 'on' : 'off'}
            onChange={(value) => setCheck(value === 'on')}
          />
        </div>
        <p className="text-[15px] text-ink-2">
          С ошибкой: <b className={cx('text-[22px] leading-none font-semibold tabular-nums', errors > 0 ? 'text-bad' : 'text-ok')}>{errors}</b> из {served.length}
        </p>
      </div>

      <div>
        <p className="mb-1.5 text-[14px] text-ink-2">
          Покупатели, по одному в секунду. Цифра — номер сервера, крест — ошибка
          {check && (
            <>
              , <HeartPulse aria-label="значок" className="inline size-4 align-[-3px] text-ink" /> — первая проверка
            </>
          )}
        </p>
        <Customers key={`${sick.join()}-${check}`} served={served} check={check} />
      </div>

      <div>
        <p className="flex items-center justify-center gap-2 rounded-lg bg-ink px-3 py-2 text-[15px] font-medium text-white">
          <Split aria-hidden className="size-4.5 rotate-180" strokeWidth={2} />
          Балансировщик
          <span className="font-mono text-[14px] text-steel">shop.example</span>
        </p>
        <ul className="grid grid-cols-3 gap-2 sm:gap-4">
          {SERVERS.map(({ name, ip }, index) => {
            const ill = sick[index]!
            const out = ill && check
            const load = loadOf(served, index)
            return (
              <li key={name} className="flex min-w-0 flex-col items-center">
                <span aria-hidden className={cx('h-5', out ? 'border-l-2 border-dashed border-steel' : 'w-1 bg-wan')} />
                <div className={cx('w-full rounded-lg border px-1.5 py-2.5 text-center transition-colors duration-200 sm:px-3', ill ? 'border-bad bg-bad-soft' : 'border-line bg-lan-soft')}>
                  <p className="flex items-center justify-center gap-1.5 font-mono text-[15px] font-semibold">
                    <Server aria-hidden className={cx('size-4.5 max-sm:hidden', ill ? 'text-bad' : 'text-lan')} strokeWidth={1.9} />
                    {name}
                  </p>
                  <p className="font-mono text-[13px] text-ink-2">{ip}</p>
                  <p className="mt-1 text-[14px] leading-tight text-ink-2">
                    <span className={cx('font-medium', ill ? 'text-bad' : 'text-ok')}>{ill ? 'отвечает 500' : 'здоров'}</span>, {out ? 'вне очереди' : 'в очереди'}
                  </p>
                  <p className="mt-1 text-[15px] font-semibold tabular-nums">{requests(load)}</p>
                  <Button size="sm" className="mt-2 min-h-9 w-full max-w-36 gap-1.5 px-1.5!" onClick={() => setSick(sick.map((value, at) => (at === index ? !value : value)))} aria-label={`${ill ? 'Починить' : 'Сломать'} ${name}`}>
                    {ill ? <Wrench aria-hidden className="size-4 max-sm:hidden" /> : <Zap aria-hidden className="size-4 max-sm:hidden" />}
                    {ill ? 'Починить' : 'Сломать'}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <p role="status" className="min-h-[4.5em] max-w-[72ch] text-[16px] sm:min-h-[3.2em]">
        <Rich text={told({ sick, check })} />
      </p>
    </div>
  )
}
