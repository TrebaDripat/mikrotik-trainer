import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Play, RotateCcw, Skull, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button } from '@/shared/ui'
import { availableOf, freeOf, kernelLine, launch, mebi, OFFERS, size, START, stop, SYSTEM, told, TOTAL, usedOf, type Memory } from './logic'

const share = (mb: number) => `${(mb / TOTAL) * 100}%`
const MOVE = { duration: 0.45, ease: 'easeInOut' } as const
/** База и api нарисованы своими цветами, остальное чернилами. */
const COLOR: Record<string, string> = { postgres: 'bg-guest', api: 'bg-lan', worker: 'bg-ink-3' }

/** На узком телефоне все пять колонок free не помещаются. Общий объём уходит первым: главное здесь - available. */
const SPARE_COLUMN = 'max-[389px]:hidden'

/** Кусок памяти. Подпись видна, если кусок достаточно широкий. */
function Piece({ mb, title, look, fresh = false }: { mb: number; title: string; look: string; fresh?: boolean }) {
  return (
    <motion.li initial={fresh ? { width: 0 } : false} animate={{ width: share(mb) }} exit={{ width: 0, backgroundColor: '#c22525' }} transition={MOVE} className={cx('flex min-w-0 flex-col justify-center overflow-hidden border-r border-paper text-center text-[13px] leading-tight whitespace-nowrap last:border-r-0', look)}>
      <span className={cx(mb < 420 ? 'sr-only' : mb < 880 && 'max-sm:sr-only')}>
        <span className="block truncate px-1 font-semibold">{title}</span>
        {size(mb)}
      </span>
    </motion.li>
  )
}

/** Полоса памяти целиком: программы, кэш, пустое место. Запускай, пока не станет тесно. */
export default function MemoryPressure() {
  const [memory, setMemory] = useState<Memory>(START)
  const { progs, cache, event } = memory
  const free = freeOf(memory)
  const available = availableOf(memory)
  const guests = progs.filter((prog) => prog.guest)
  const cells: [string, string, boolean?][] = [
    ['total', mebi(TOTAL)],
    ['used', mebi(usedOf(memory))],
    ['free', mebi(free)],
    ['buff/cache', mebi(cache)],
    ['available', mebi(available), true],
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {OFFERS.map((offer) => (
          <Button key={offer.title} size="sm" className="min-h-10" onClick={() => setMemory(launch(memory, offer))}>
            <Play aria-hidden className="size-4" />
            {offer.title}, {size(offer.mem)}
          </Button>
        ))}
        <Button look="ghost" size="sm" className="min-h-10" disabled={memory === START} onClick={() => setMemory(START)}>
          <RotateCcw aria-hidden className="size-4" />
          Сначала
        </Button>
      </div>

      <div>
        <ul aria-label="Из чего состоит память" className="flex h-20 overflow-hidden rounded-lg border-2 border-ink bg-paper">
          <Piece mb={SYSTEM} title="Система" look="bg-ink text-white" />
          <AnimatePresence initial={false}>
            {progs.map((prog) => (
              <Piece key={prog.pid} fresh mb={prog.mem} title={prog.title} look={cx(COLOR[prog.title] ?? 'bg-ink-2', 'text-white')} />
            ))}
          </AnimatePresence>
          <Piece mb={cache} title="Кэш" look="bg-steel/45 text-ink" />
          <Piece mb={free} title="Пусто" look="bg-paper text-ink-2" />
        </ul>
        <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-ink-2">
          {[['bg-guest', 'postgres'], ['bg-lan', 'api'], ['bg-ink-3', 'worker'], ['bg-ink-2', 'твои программы'], ['bg-steel/45', 'кэш: недавно прочитанные файлы']].map(([look, word]) => (
            <span key={word} className="flex items-center gap-1.5">
              <span aria-hidden className={cx('size-3 rounded-sm', look)} />
              {word}
            </span>
          ))}
        </p>
      </div>

      <div className="grid items-start gap-x-6 gap-y-3 min-[720px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="min-w-0 rounded-lg bg-ink px-3.5 py-2.5 font-mono text-[13px] leading-6 text-white sm:text-[14px]">
          <p>
            <span className="text-steel">$</span> free -h
          </p>
          <table className="w-full border-collapse text-right whitespace-nowrap">
            <thead>
              <tr>
                <th className="max-sm:hidden">
                  <span className="sr-only">Что</span>
                </th>
                {cells.map(([name, , main]) => (
                  <th key={name} scope="col" className={cx('pl-2 font-normal', main ? 'font-semibold underline underline-offset-4' : 'text-steel', name === 'total' && SPARE_COLUMN)}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" className="text-left font-normal text-steel max-sm:hidden">
                  Mem:
                </th>
                {cells.map(([name, value, main]) => (
                  <td key={name} className={cx('pl-2 tabular-nums', main ? 'font-semibold' : 'text-steel', name === 'total' && SPARE_COLUMN)}>
                    {value}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="flex min-h-10 flex-wrap items-center gap-1.5">
          {guests.length === 0 && <p className="text-[15px] text-ink-2">Работает только магазин. Запущенное появится здесь, и его можно будет остановить.</p>}
          {guests.map((prog) => (
            <Button key={prog.pid} size="sm" className="min-h-9 gap-1.5 px-2.5" aria-label={`Остановить: ${prog.title}, номер ${prog.pid}`} onClick={() => setMemory(stop(memory, prog.pid))}>
              <span className="font-mono text-ink-2">{prog.pid}</span>
              {prog.title}
              <X aria-hidden className="size-4" />
            </Button>
          ))}
        </div>
      </div>

      <div role="status" className="min-h-[5.6em] max-w-[72ch] space-y-2 text-[16px]">
        <p>{told(memory)}</p>
        {event.kind === 'killed' && (
          <motion.p key={memory.nextPid} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }} className="flex gap-2 rounded-lg bg-bad-soft px-3 py-2 font-mono text-[13px] [overflow-wrap:anywhere]">
            <Skull aria-hidden className="mt-0.5 size-4 shrink-0 text-bad" />
            {kernelLine(event.victim)}
          </motion.p>
        )}
      </div>
    </div>
  )
}
