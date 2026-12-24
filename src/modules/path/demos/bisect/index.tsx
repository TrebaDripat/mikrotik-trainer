import { useState } from 'react'
import { motion } from 'framer-motion'
import { Building2, Cable, Check, Globe, Laptop, Lightbulb, Network, RotateCcw, Router, Shield, Signpost, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { checksInRow, EVERYONE, hide, isUseful, LINKS, middle, narrow, passes } from './logic'

const ICONS: LucideIcon[] = [Laptop, Cable, Network, Router, Shield, Building2, Signpost, Globe]

function plural(count: number, one: string, few: string, many: string): string {
  const tens = count % 100
  const units = count % 10
  if (units === 1 && tens !== 11) return `${count} ${one}`
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? `${count} ${few}` : `${count} ${many}`
}
const checksText = (count: number) => plural(count, 'проверка', 'проверки', 'проверок')

/** Восемь звеньев, одно сломано: ученик проверяет и видит, как половина подозреваемых отпадает. */
export default function Bisect() {
  // Первое дело одинаковое у всех: поломка дальше середины, и сразу видно, что дал один ping роутера.
  const [broken, setBroken] = useState(6)
  const [suspects, setSuspects] = useState(EVERYONE)
  const [checked, setChecked] = useState<number[]>([])
  const [useless, setUseless] = useState<number | null>(null)
  const [hint, setHint] = useState(false)

  const left = suspects.to - suspects.from + 1
  const found = left === 1
  const last = checked.at(-1)

  const check = (at: number) => {
    if (found) return
    setHint(false)
    if (!isUseful(suspects, at)) return setUseless(at)
    setUseless(null)
    setSuspects(narrow(suspects, at, broken))
    setChecked([...checked, at])
  }
  const again = () => {
    setBroken(hide(broken, Math.random()))
    setSuspects(EVERYONE)
    setChecked([])
    setUseless(null)
  }

  let told: string
  if (found) {
    const inRow = checksInRow(broken)
    const compare = checked.length < inRow ? `Подряд от ноутбука ушло бы ${inRow}.` : checked.length === inRow ? 'Подряд от ноутбука вышло бы столько же: поломка была близко.' : `Подряд от ноутбука хватило бы ${inRow}: поломка была близко. Но заранее этого не знает никто, а пополам всегда выходит три.`
    told = `Нашлось: ${LINKS[broken]!.fault}. Твой счёт: ${checksText(checked.length)}. ${compare}`
  } else if (useless !== null) {
    told = useless > suspects.to || useless === LINKS.length - 1 ? 'Это и так известно: дальше поломки ничего не работает. Проверяй внутри подозреваемых.' : useless === suspects.to ? 'Здесь проверка уже не прошла. Второй раз она скажет то же самое.' : 'Это звено уже вне подозрений: проверка дальше него прошла.'
  } else if (last === undefined) {
    told = 'Марина говорит: сайт не открывается. Сломано одно звено из восьми. Щёлкни звено, до которого хочешь проверить дорогу.'
  } else {
    told = passes(last, broken)
      ? `«${LINKS[last]!.name}» прошёл проверку, значит всё до него включительно цело. Подозреваемых осталось ${left}.`
      : `Проверка «${LINKS[last]!.name}» не прошла: поломка здесь или раньше. Подозреваемых осталось ${left}.`
  }

  return (
    <div className="space-y-4">
      <ol className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-4 min-[820px]:grid-cols-8">
        {LINKS.map((link, index) => {
          const Icon = ICONS[index]!
          const suspect = index >= suspects.from && index <= suspects.to
          const fine = index < suspects.from
          const guilty = found && index === broken
          const state = guilty ? 'сломано' : suspect ? 'возможно' : fine ? 'цело' : 'после поломки'
          return (
            <li key={link.id}>
              <button
                type="button"
                onClick={() => check(index)}
                aria-disabled={found}
                className={cx(
                  'flex h-full w-full flex-col items-center gap-1 rounded-lg border-2 px-1 pt-3 pb-2 text-center transition-colors duration-200',
                  guilty && 'border-bad bg-bad-soft',
                  !guilty && suspect && 'border-ink bg-paper hover:bg-sunken',
                  !guilty && fine && 'border-ok-soft bg-ok-soft',
                  !guilty && !suspect && !fine && 'border-sunken bg-sunken text-ink-3',
                  hint && index === middle(suspects) && 'bg-tape! outline-2 outline-offset-2 outline-ink',
                )}
              >
                <Icon aria-hidden className="size-6" strokeWidth={1.75} />
                <span className="text-[15px] font-medium">{link.name}</span>
                <span className={cx('flex items-center gap-1 text-[13px]', guilty ? 'font-semibold text-bad' : fine ? 'text-ok' : 'text-ink-2')}>
                  {fine && <Check aria-hidden className="size-3.5" />}
                  {guilty && <X aria-hidden className="size-3.5" />}
                  {state}
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-[16px]">
          Проверок: <b className="font-semibold tabular-nums">{checked.length}</b>
        </p>
        {found ? (
          <Button look="primary" onClick={again}>
            <RotateCcw aria-hidden className="size-4" />
            Ещё раз
          </Button>
        ) : (
          <Button onClick={() => setHint(true)}>
            <Lightbulb aria-hidden className="size-4" />
            Где середина?
          </Button>
        )}
      </div>

      <div role="status" className="min-h-[4.8em] max-w-[68ch] text-[16px]">
        <p>{told}</p>
        {hint && <p className="mt-1.5">Одна проверка посередине снимает подозрение сразу с половины звеньев. С краю она снимает его с одного.</p>}
      </div>

      {checked.length > 0 && (
        <ol className="max-w-[68ch] divide-y divide-line border-y border-line text-[15px]">
          {checked.map((at) => {
            const ok = passes(at, broken)
            return (
              <motion.li key={at} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="flex items-baseline justify-between gap-4 py-2">
                <span>
                  <Rich text={LINKS[at]!.check} />
                </span>
                <b className={cx('shrink-0 font-semibold', ok ? 'text-ok' : 'text-bad')}>{ok ? 'да' : 'нет'}</b>
              </motion.li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
