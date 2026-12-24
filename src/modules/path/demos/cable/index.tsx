import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, RotateCcw, X, Zap } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Segmented } from '@/shared/ui'
import { isCrossover, linkSpeed, T568B, testCable, wireById, type Wire, type WireId } from './logic'

/** Порядок в лотке: вперемешку, но всегда одинаково. */
const TRAY: WireId[] = ['g', 'wbr', 'o', 'wb', 'wg', 'br', 'wo', 'b']
const EMPTY: (WireId | null)[] = Array(8).fill(null)

/** Полоски с резкими краями: белая жила с цветной ниткой, как в настоящем кабеле. */
const paint = ({ color, striped }: Wire) => ({ background: striped ? `repeating-linear-gradient(160deg, #fff 0 7px, ${color} 7px 12px)` : color })

function Strand({ wire, className }: { wire: Wire; className?: string }) {
  return <span aria-hidden style={paint(wire)} className={cx('block w-3.5 rounded-full ring-1 ring-ink/40', className)} />
}

function Crimp() {
  const still = useReducedMotion()
  const [slots, setSlots] = useState(EMPTY)
  const [tested, setTested] = useState(false)
  const full = slots.every((id) => id !== null)
  const lamps = full ? testCable(slots as WireId[]) : []
  const wrong = lamps.filter((lamp, index) => lamp !== index + 1).length

  const put = (id: WireId) => {
    setSlots(slots.with(slots.indexOf(null), id))
    setTested(false)
  }
  const take = (index: number) => {
    setSlots(slots.with(index, null))
    setTested(false)
  }
  const reset = () => {
    setSlots(EMPTY)
    setTested(false)
  }

  const told = !full
    ? `Контакт ${slots.indexOf(null) + 1}: какая жила сюда? Лишнюю можно вынуть щелчком. Подсказка: первой идёт бело-оранжевая.`
    : !tested
      ? 'Все жилы в разъёме. Прежде чем обжимать, проверь тестером.'
      : wrong === 0
        ? 'Лампочки загорелись по порядку, 1–8. Дальний конец обжат так же, кабель готов.'
        : isCrossover(slots as WireId[])
          ? 'Это порядок T568A. На дальнем конце T568B, и вышел перекрёстный кабель. Современные порты разберутся сами, но в розетки делают одинаковые концы.'
          : `Не на своих местах: ${wrong}. Там, где номера не совпали, ток приходит не на тот контакт. Вынь эти жилы и поставь заново.`

  return (
    <>
      <div className="mx-auto max-w-[460px] rounded-lg border-2 border-steel bg-sunken px-2 pt-2 pb-3">
        <ol aria-label="Контакты разъёма" className="grid grid-cols-8 gap-1">
          {slots.map((id, index) => {
            const wire = id && wireById(id)
            const ok = lamps[index] === index + 1
            return (
              <li key={index} className="text-center">
                <span className="font-mono text-[14px]">{index + 1}</span>
                <button
                  type="button"
                  disabled={!wire}
                  onClick={() => take(index)}
                  aria-label={wire ? `Контакт ${index + 1}: ${wire.name}. Вынуть` : `Контакт ${index + 1} пуст`}
                  className={cx('grid h-24 w-full justify-items-center rounded-md', wire ? 'hover:bg-ink/8' : 'border border-dashed border-steel')}
                >
                  {wire && (
                    <motion.span key={id} initial={still ? false : { y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.18 }}>
                      <Strand wire={wire} className="h-24" />
                    </motion.span>
                  )}
                </button>
                <span className="mt-1 block h-10 text-[13px]">
                  {tested && full && (
                    <motion.span initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: still ? 0 : index * 0.12, duration: 0.15 }} className={cx('grid justify-items-center font-mono font-semibold', ok ? 'text-ok' : 'text-bad')}>
                      {ok ? <Check aria-hidden className="size-4" strokeWidth={3} /> : <X aria-hidden className="size-4" strokeWidth={3} />}
                      <span>→{lamps[index]}</span>
                    </motion.span>
                  )}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      <ul aria-label="Свободные жилы" className="grid min-h-[104px] grid-cols-2 content-start gap-1.5 sm:grid-cols-4">
        {TRAY.filter((id) => !slots.includes(id)).map((id) => (
          <li key={id}>
            <button type="button" onClick={() => put(id)} className="flex min-h-10 w-full items-center gap-2 rounded-lg border border-line px-2 text-left text-[14px] leading-tight hover:border-ink-3 hover:bg-sunken">
              <Strand wire={wireById(id)} className="h-7 shrink-0" />
              {wireById(id).name}
            </button>
          </li>
        ))}
        {full && (
          <li className="col-span-full flex flex-wrap gap-2">
            <Button look="primary" onClick={() => setTested(true)}>
              <Zap aria-hidden className="size-4" />
              Проверить тестером
            </Button>
            <Button look="ghost" onClick={reset}>
              <RotateCcw aria-hidden className="size-4" />
              Вынуть все
            </Button>
          </li>
        )}
      </ul>
      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {told}
      </p>
    </>
  )
}

const RESULT = {
  gigabit: { speed: '1 Гбит/с', className: 'text-ok', text: 'Все четыре пары целы, порты договорились на гигабит. Щёлкни по жиле, чтобы её перебить.' },
  hundred: { speed: '100 Мбит/с', className: 'text-guest', text: 'Гигабиту нужны все восемь жил, а сотне хватает контактов 1, 2, 3 и 6. Они целы, поэтому порты обычно соглашаются на 100 Мбит/с. Сеть работает, и о поломке никто не знает.' },
  none: { speed: 'линка нет', className: 'text-bad', text: 'Задет один из контактов 1, 2, 3 или 6. Без них не поднимется даже 100 Мбит/с. Обычно лампочка порта просто не горит.' },
} as const

function Break() {
  const [broken, setBroken] = useState<number[]>([4])
  const result = RESULT[linkSpeed(broken)]
  const toggle = (pin: number) => setBroken(broken.includes(pin) ? broken.filter((one) => one !== pin) : [...broken, pin])
  return (
    <>
      <div className="grid gap-4 min-[620px]:grid-cols-[minmax(0,1fr)_180px]">
        <ul aria-label="Жилы кабеля" className="space-y-1">
          {T568B.map((wire, index) => {
            const pin = index + 1
            const cut = broken.includes(pin)
            return (
              <li key={wire.id}>
                <button type="button" aria-pressed={cut} aria-label={`Жила ${pin}, ${wire.name}: ${cut ? 'перебита' : 'цела'}`} onClick={() => toggle(pin)} className="flex h-9 w-full items-center gap-2 rounded-md px-1 hover:bg-ink/8">
                  <span className="w-3 font-mono text-[14px]">{pin}</span>
                  <span className={cx('h-3 flex-1 ring-1 ring-ink/40', cut ? 'rounded-l-full' : 'rounded-full')} style={paint(wire)} />
                  {cut && (
                    <>
                      <X aria-hidden className="size-5 text-bad" strokeWidth={3} />
                      <span className="h-3 flex-1 rounded-r-full ring-1 ring-ink/40" style={paint(wire)} />
                    </>
                  )}
                  <span className="w-3 font-mono text-[14px]">{pin}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="self-center">
          <p className="text-[15px] text-ink-2">Порты договорились:</p>
          <p className={cx('text-3xl font-semibold', result.className)}>{result.speed}</p>
          {broken.length > 0 && (
            <Button size="sm" className="mt-3 min-h-9" onClick={() => setBroken([])}>
              Заменить кабель
            </Button>
          )}
        </div>
      </div>
      <p role="status" className="min-h-[4.6em] max-w-[68ch] text-[16px]">
        {result.text}
      </p>
    </>
  )
}

/** Обжать разъём по T568B, а потом посмотреть, что делает одна перебитая жила. */
export default function Cable() {
  const [mode, setMode] = useState<'crimp' | 'break'>('crimp')
  return (
    <div className="space-y-4">
      <Segmented label="Что делаем" options={[{ value: 'crimp', label: 'Разложить жилы' }, { value: 'break', label: 'Перебита жилка' }]} value={mode} onChange={setMode} />
      {mode === 'crimp' ? <Crimp /> : <Break />}
    </div>
  )
}
