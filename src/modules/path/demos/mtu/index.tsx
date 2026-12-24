import { useId, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Wrench, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Segmented } from '@/shared/ui'
import { drive, PING, ROAD, TUNNEL, type Kind, type Outcome } from './logic'

/** Высоты условные: разница между 1500 и 1420 в честном масштабе не видна. */
const GATE = 56
const heightOf = (size: number) => (size > TUNNEL ? GATE + 8 + ((size - TUNNEL) / (ROAD - TUNNEL)) * 18 : 16 + (size / TUNNEL) * (GATE - 22))

const TOLD: Record<Outcome['result'], string> = {
  fits: 'Пакет меньше узкого места и проходит целиком.',
  trimmed: 'Роутер вписал в начало разговора меньший MSS. Обе стороны сразу режут файл на куски, которые пролезут, и застревать нечему.',
  split: 'Дробить можно, и роутер разрезал пакет на два. Доедет, но работы вдвое больше, а потеря любого куска губит весь пакет.',
  stuck: 'Пакет не пролез, а резать его запрещено. Роутер выбросил его и отправил назад записку «слишком большой», но она не дошла. Отправитель ничего не знает и шлёт такой же пакет снова и снова.',
  shrunk: 'Первый большой пакет роутер выбросил, но записка «слишком большой» дошла. Отправитель сам уменьшил пакеты, и файл поехал.',
}

const PING_TOLD = 'Пакет не пролез, и роутер его выбросил. Записка «слишком большой» дошла, но меньше ping от неё не станет: его размер задаёшь ты.'

/** Ползунок размера пакета и узкое место на дороге: видно, почему ping идёт, а файл стоит. */
export default function Mtu() {
  const [kind, setKind] = useState<Kind>('file')
  const [size, setSize] = useState<number>(ROAD)
  const [whole, setWhole] = useState(true)
  const [mss, setMss] = useState(false)
  const [noteLost, setNoteLost] = useState(true)
  const still = useReducedMotion()
  const slider = useId()
  const { result, parts } = drive({ kind, size, whole, mss, noteLost })
  const stuck = result === 'stuck'

  const chooseKind = (next: Kind) => {
    setKind(next)
    setSize(next === 'ping' ? PING : ROAD)
  }

  const office = [
    { name: 'Обычный ping, 60 байт', ok: drive({ kind: 'ping', size: PING, whole, mss, noteLost }).result !== 'stuck', yes: 'отвечает', no: 'молчит' },
    { name: 'Большой файл, пакеты по 1500', ok: drive({ kind: 'file', size: ROAD, whole, mss, noteLost }).result !== 'stuck', yes: 'копируется', no: 'стоит на месте' },
  ]

  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <Segmented
          label="Что отправляем"
          options={[
            { value: 'ping', label: 'Ping' },
            { value: 'file', label: 'Файл' },
          ]}
          value={kind}
          onChange={chooseKind}
        />
        <div className="min-w-56 flex-1">
          <label htmlFor={slider} className="flex justify-between text-[15px]">
            <span className="font-medium">Размер пакета</span>
            <span className="tabular-nums">{size} байт</span>
          </label>
          <input id={slider} type="range" min={PING} max={ROAD} step={10} value={size} onChange={(event) => setSize(Number(event.target.value))} className="h-9 w-full cursor-pointer accent-ink" />
        </div>
      </div>

      <div>
        <p className="mb-1 text-[14px] text-ink-2">Дорога пропускает до {ROAD} байт, туннель на ней уже</p>
        <div className="relative h-28 overflow-hidden rounded-lg bg-sunken">
          {/* Стенки туннеля: всё, что выше просвета, упирается в них. */}
          <div aria-hidden className="absolute inset-y-0 left-[42%] w-[26%]">
            <span className="absolute inset-x-0 top-0 h-7 rounded-b-md bg-wan" />
            <span className="absolute inset-x-0 bottom-0 h-7 rounded-t-md bg-wan" />
          </div>
          <span className="absolute top-0.5 left-[42%] w-[26%] text-center text-[13px] font-medium text-white">до {TUNNEL}</span>
          <motion.div
            key={`${kind}${result}`}
            aria-hidden
            className="absolute inset-y-0 left-0 flex w-full items-center"
            initial={{ x: still ? (stuck ? '14%' : '72%') : '0%' }}
            animate={{ x: stuck ? '14%' : '72%' }}
            transition={{ duration: still ? 0 : 0.7, ease: 'easeInOut' }}
          >
            <span className="flex w-[27%] items-center justify-end gap-1">
              {parts.map((part, index) => (
                <span key={index} style={{ height: heightOf(part) }} className={cx('grid min-w-0 place-items-center rounded-md text-[13px] font-medium text-white tabular-nums', parts.length > 1 ? 'w-1/2' : 'w-full max-w-24', stuck ? 'bg-bad' : 'bg-ink')}>
                  {part}
                </span>
              ))}
            </span>
          </motion.div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-[16px]">
          <input type="checkbox" checked={whole} onChange={(event) => setWhole(event.target.checked)} className="size-5 accent-ink" />
          На пакетах стоит «Не дробить»
        </label>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-[16px]">
          <input type="checkbox" checked={noteLost} onChange={(event) => setNoteLost(event.target.checked)} className="size-5 shrink-0 accent-ink" />
          Записку «слишком большой» по дороге выбрасывают
        </label>
        <Button look={mss ? 'secondary' : 'primary'} onClick={() => setMss(!mss)}>
          <Wrench aria-hidden className="size-4" />
          {mss ? 'Вернуть MSS как было' : 'Подправить MSS'}
        </Button>
      </div>

      <ul className="grid gap-x-6 gap-y-1.5 text-[15px] @min-[600px]:grid-cols-2">
        {office.map(({ name, ok, yes, no }) => {
          const Mark = ok ? Check : X
          return (
            <li key={name} className="flex gap-2">
              <Mark aria-hidden className={cx('mt-0.5 size-5 shrink-0', ok ? 'text-ok' : 'text-bad')} strokeWidth={2.5} />
              <span>
                {name}: <b className="font-semibold">{ok ? yes : no}</b>
              </span>
            </li>
          )
        })}
      </ul>

      <p role="status" className="min-h-[4.5em] max-w-[68ch] text-[16px]">
        {stuck && !noteLost ? PING_TOLD : TOLD[result]}
        {stuck && mss && ' MSS здесь не помог: это договорённость TCP, а ping в ней не участвует.'}
      </p>
    </div>
  )
}
