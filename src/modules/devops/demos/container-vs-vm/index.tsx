import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bug, Plus, RotateCcw } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Button } from '@/shared/ui'
import { FRESH, hack, isTaken, put, room, rowsOf, told, TOTAL, usedBy, WAYS, type State, type Way } from './logic'

const LINE = 'h-5 rounded-sm text-[13px] leading-5'
const gigabytes = (megabytes: number) => (megabytes / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 2 })
const programs = (count: number) => `${count} ${plural(count, 'программа', 'программы', 'программ')}`

/** На телефоне серверы стоят рядом, как и на широком экране, поэтому длинные подписи там короче. */
const Wide = ({ children }: { children: string }) => <span className="max-sm:hidden">{children}</span>

/** Память сервера строками по 500 МБ: внизу его система, на ней всё остальное. */
function Memory({ way, state: { count, hacked, last } }: { way: Way; state: State }) {
  const many = typeof last === 'object' && last.many
  const rows = rowsOf(way, count[way])
  const lost = hacked && way === 'container'
  return (
    <div
      role="img"
      aria-label={`Память сервера: занято ${gigabytes(usedBy(way, count[way]))} ГБ из ${gigabytes(TOTAL)}, ${programs(count[way])}`}
      className="flex flex-col-reverse gap-[3px] rounded-lg bg-sunken p-2 ring-1 ring-line ring-inset"
    >
      <p className={cx(LINE, 'truncate px-2 text-white transition-colors duration-300', lost ? 'bg-bad' : 'bg-ink')}>{lost ? <>ядро<Wide> сервера</Wide> у злодея</> : <>система сервера<Wide> и её ядро</Wide></>}</p>
      <AnimatePresence initial={false}>
        {rows.map((inside, row) => {
          const taken = hacked && inside > 0 && isTaken(way, row)
          return (
            <div key={row} className={cx(LINE, 'grid grid-cols-10 gap-[3px] bg-ink/5')}>
              {way === 'vm' && inside > 0 && (
                <motion.span
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: many ? 0.25 : 0.7, delay: many ? row * 0.08 : 0, ease: 'linear' }}
                  className={cx('col-span-9 origin-left truncate rounded-sm px-2 transition-colors duration-300', taken ? 'bg-bad text-white' : 'bg-steel text-ink')}
                >
                  {taken ? <><Wide>машина </Wide>у злодея</> : <>своя система<Wide> и своё ядро</Wide></>}
                </motion.span>
              )}
              {Array.from({ length: inside }, (_, index) => (
                <motion.span
                  key={index}
                  initial={{ opacity: 0, scale: 0.3 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.15, delay: way === 'vm' ? (many ? row * 0.08 + 0.25 : 0.7) : many ? (row * 10 + index) * 0.008 : 0 }}
                  className={cx('rounded-sm transition-colors duration-300', taken ? 'bg-bad' : 'bg-lan')}
                />
              ))}
              {inside === 0 && rows[row - 1] !== 0 && <span className="col-span-10 px-2 text-ink-3">свободно</span>}
            </div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}

/** Два одинаковых сервера: ученик ставит программы и видит, куда уходят память и время. */
export default function ContainerVsVm() {
  const [state, setState] = useState<State>(FRESH)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-x-3 sm:gap-x-8">
        {WAYS.map(({ id: way, title, start }) => {
          const count = state.count[way]
          const full = count === room(way)
          return (
            <section key={way} aria-label={title} className="min-w-0 space-y-2">
              <h4 className="font-semibold max-sm:flex max-sm:min-h-13 max-sm:items-end max-sm:leading-snug">{title}</h4>
              <Memory way={way} state={state} />
              <p className="text-[15px]">
                <b className="font-semibold tabular-nums">{programs(count)}</b>, занято {gigabytes(usedBy(way, count))} из {gigabytes(TOTAL)} ГБ
                <span className="block text-ink-2">Новая отвечает {start}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button look="primary" disabled={full} onClick={() => setState(put(state, way))}>
                  <Plus aria-hidden className="size-4" />
                  {full ? 'Мест нет' : <span>Поставить<Wide> программу</Wide></span>}
                </Button>
                <Button disabled={full} onClick={() => setState(put(state, way, true))}>
                  До отказа
                </Button>
              </div>
            </section>
          )
        })}
      </div>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {told(state)}
      </p>
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <Button onClick={() => setState(hack(state))} disabled={state.hacked}>
          <Bug aria-hidden className="size-4" />
          Взломать первую программу
        </Button>
        <Button look="ghost" onClick={() => setState(FRESH)} disabled={state === FRESH}>
          <RotateCcw aria-hidden className="size-4" />
          Сначала
        </Button>
      </div>
    </div>
  )
}
