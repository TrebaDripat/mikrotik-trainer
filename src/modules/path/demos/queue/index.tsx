import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Download, Phone } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Segmented } from '@/shared/ui'
import { BEARABLE, CALL, CALM, CHANNEL, climb, loadOf, nextDelay, type Mode } from './logic'

/** Сколько замеров помещается на графике и какая задержка у верхнего края. */
const POINTS = 36
const TOP = 360
const SLOTS = 12

/** График задержки: новые замеры приходят справа. */
function DelayChart({ line }: { line: number[] }) {
  const x = (index: number) => ((POINTS - line.length + index) / (POINTS - 1)) * 100
  const y = (delay: number) => 100 - (delay / TOP) * 100
  const bad = line.at(-1)! > BEARABLE
  return (
    <div className="relative ml-14 h-36 border-b border-l border-line">
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <line x1="0" x2="100" y1={y(BEARABLE)} y2={y(BEARABLE)} className="stroke-ink-3" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <polyline points={line.map((delay, index) => `${x(index)},${y(delay)}`).join(' ')} fill="none" className={bad ? 'stroke-bad' : 'stroke-ok'} strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute right-full mr-2 -translate-y-1/2 text-sm whitespace-nowrap text-ink-2" style={{ top: `${y(BEARABLE)}%` }}>
        {BEARABLE} мс
      </span>
    </div>
  )
}

/** Хвост перед каналом: чем больше чужих посылок впереди, тем дольше ждёт звонок. */
function Line({ ahead }: { ahead: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex min-w-0 flex-1 justify-end gap-1 overflow-hidden rounded-lg bg-sunken p-1.5 ring-1 ring-line ring-inset">
        <motion.span layout transition={{ duration: 0.2 }} className="grid h-7 w-7 shrink-0 place-items-center rounded bg-lan text-white">
          <Phone aria-hidden className="size-4" />
        </motion.span>
        {Array.from({ length: ahead }, (_, index) => (
          <span key={index} className="h-7 max-w-6 min-w-1.5 flex-1 rounded bg-steel" />
        ))}
      </span>
      <span className="shrink-0 rounded-r-lg bg-wan px-3 py-2 text-[15px] font-medium text-white">Канал {CHANNEL}</span>
    </div>
  )
}

const speed = (value: number) => `${value.toLocaleString('ru', { maximumFractionDigits: 1 })} Мбит/с`

/** Один качает, второй звонит: предел для скачивания убирает хвост, в котором застрял звонок. */
export default function Queue() {
  const still = useReducedMotion()
  const [mode, setMode] = useState<Mode>('free')
  const [limit, setLimit] = useState(30)
  // Первый кадр уже с бедой: скачивание началось, и задержка поползла вверх.
  const [line, setLine] = useState(() => [CALM, CALM, CALM, CALM, ...climb(CALM, loadOf('free', 0).delay)])

  const { download, full, delay: goal } = loadOf(mode, limit)
  const delay = line.at(-1)!

  useEffect(() => {
    if (delay === goal) return
    const timer = setTimeout(() => setLine((old) => [...old, still ? goal : nextDelay(old.at(-1)!, goal)].slice(-POINTS)), still ? 0 : 180)
    return () => clearTimeout(timer)
  }, [delay, goal, still])

  const told =
    mode === 'free'
      ? 'Скачивание заняло канал целиком. Звонку нужна всего десятая доля мегабита, но он стоит в общем хвосте за чужими посылками, и голос опаздывает.'
      : full
        ? `Предел ${limit} Мбит/с не меньше самого канала, поэтому он ничего не держит. Хвост остался на месте.`
        : `Скачивание упёрлось в свои ${limit} Мбит/с, и в канале осталось свободное место. Звонок проходит без ожидания, хотя скорости ему никто не добавлял.`

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        <Segmented
          label="Правило скорости"
          options={[
            { value: 'free' as Mode, label: 'Без предела' },
            { value: 'limited' as Mode, label: 'С пределом' },
          ]}
          value={mode}
          onChange={setMode}
        />
        <label className={cx('flex flex-wrap items-center gap-3 text-[15px]', mode === 'free' && 'text-ink-3')}>
          <span>
            Предел для скачивания: <b className="inline-block w-[6.2em] font-semibold tabular-nums">{limit} Мбит/с</b>
          </span>
          <input type="range" min={5} max={60} step={5} value={limit} disabled={mode === 'free'} onChange={(event) => setLimit(Number(event.target.value))} className="w-48 accent-ink" />
        </label>
      </div>

      <div className="grid gap-x-8 gap-y-5 min-[720px]:grid-cols-2">
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-[15px] font-medium">Хвост перед каналом</p>
            <Line ahead={Math.round(((delay - CALM) / (TOP - CALM)) * (SLOTS + 1))} />
          </div>
          <dl className="divide-y divide-line border-y border-line text-[16px]">
            <div className="flex items-center gap-3 py-2">
              <Download aria-hidden className="size-5 text-ink-2" />
              <dt className="flex-1">Качает файл</dt>
              <dd className="font-semibold tabular-nums">{speed(download)}</dd>
            </div>
            <div className="flex items-center gap-3 py-2">
              <Phone aria-hidden className="size-5 text-lan" />
              <dt className="flex-1">Звонит</dt>
              <dd className="font-semibold tabular-nums">{speed(CALL)}</dd>
            </div>
            <div className="flex items-center gap-3 py-2">
              <span aria-hidden className="size-5" />
              <dt className="flex-1">Осталось свободно</dt>
              <dd className="font-semibold tabular-nums">{speed(CHANNEL - CALL - download)}</dd>
            </div>
          </dl>
        </div>
        <div>
          <p className="mb-1.5 flex justify-between gap-3 text-[15px]">
            <span className="font-medium">Голос опаздывает на</span>
            <b className={cx('font-semibold tabular-nums', delay > BEARABLE ? 'text-bad' : 'text-ok')}>
              {Math.round(delay)} мс, {delay > BEARABLE ? 'булькает' : 'слышно хорошо'}
            </b>
          </p>
          <DelayChart line={line} />
          <p className="mt-1.5 text-sm text-ink-2">Выше пунктира собеседники перебивают друг друга. Числа примерные: в жизни они зависят от провайдера и роутера.</p>
        </div>
      </div>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {told}
      </p>
    </div>
  )
}
