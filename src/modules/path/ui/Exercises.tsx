import { useId, useMemo, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Check, ChevronDown, RotateCcw, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { scrambled } from '../shuffle'
import type { Block } from '../types'

type Of<K> = Omit<Extract<Block, { kind: K }>, 'kind'>

/** Рамка упражнения: вопрос сверху, ответ ниже. */
function Exercise({ ask, children }: { ask: string; children: ReactNode }) {
  const title = useId()
  return (
    <section aria-labelledby={title} className="rounded-xl border border-line bg-paper p-4 sm:p-5">
      <h4 id={title} className="text-[17px] font-semibold">
        <Rich text={ask} />
      </h4>
      <div className="mt-3">{children}</div>
    </section>
  )
}

/** Верно или нет: значок, слово и пояснение, а не один только цвет. */
export function Verdict({ ok, children, className }: { ok: boolean; children: ReactNode; className?: string }) {
  const Icon = ok ? Check : X
  return (
    <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className={cx('flex gap-2.5 rounded-lg px-3 py-2 text-[16px]', ok ? 'bg-ok-soft' : 'bg-bad-soft', className)}>
      <Icon aria-hidden className={cx('mt-1 size-4.5 shrink-0', ok ? 'text-ok' : 'text-bad')} strokeWidth={2.5} />
      <span>
        <b className="font-semibold">{ok ? 'Верно.' : 'Не то.'}</b> {children}
      </span>
    </motion.p>
  )
}

/** Расставить по порядку: щёлкай сначала первое, потом второе. */
export function OrderBlock({ ask, items, why }: Of<'order'>) {
  const mixed = useMemo(() => scrambled(items.length, ask), [items.length, ask])
  const [done, setDone] = useState(0)
  const [wrong, setWrong] = useState<number | null>(null)
  const finished = done === items.length

  const choose = (index: number) => {
    if (index === done) {
      setDone(done + 1)
      setWrong(null)
    } else setWrong(index)
  }

  return (
    <Exercise ask={ask}>
      {done > 0 && (
        <ol className="mb-3 space-y-1.5">
          {items.slice(0, done).map((item, index) => (
            <motion.li key={item} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.18 }} className="flex items-baseline gap-3 rounded-lg bg-ok-soft px-3 py-2 text-[16px]">
              <span className="w-4 shrink-0 text-right font-semibold text-ok tabular-nums">{index + 1}</span>
              <span>
                <Rich text={item} />
              </span>
            </motion.li>
          ))}
        </ol>
      )}
      {!finished && (
        <>
          <p className="mb-2 text-[15px] text-ink-2">{done === 0 ? 'Щёлкни то, с чего начинают, потом следующее.' : 'Что дальше?'}</p>
          <ul className="space-y-1.5">
            {mixed
              .filter((index) => index >= done)
              .map((index) => (
                <li key={index}>
                  <button
                    type="button"
                    onClick={() => choose(index)}
                    className={cx('w-full rounded-lg border px-3 py-2 text-left text-[16px] transition-colors duration-150 hover:border-ink-3 hover:bg-sunken', wrong === index ? 'border-bad bg-bad-soft' : 'border-line bg-paper')}
                  >
                    <Rich text={items[index]!} />
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}
      <div aria-live="polite" className="mt-3 empty:hidden">
        {wrong !== null && !finished && <Verdict ok={false}>До этого нужно сделать кое-что ещё.</Verdict>}
        {finished && (
          <Verdict ok>
            <Rich text={why} />
          </Verdict>
        )}
      </div>
      {finished && (
        <Button look="ghost" size="sm" className="mt-2 min-h-9" onClick={() => setDone(0)}>
          <RotateCcw aria-hidden className="size-4" />
          Ещё раз
        </Button>
      )}
    </Exercise>
  )
}

/** Разложить по полкам: у каждой строки свои кнопки, пояснение видно сразу. */
export function SortBlock({ ask, bins, items }: Of<'sort'>) {
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const right = items.filter((item, index) => answers[index] === item.bin).length
  return (
    <Exercise ask={ask}>
      <ul className="divide-y divide-line border-y border-line">
        {items.map((item, index) => {
          const answer = answers[index]
          return (
            <li key={item.text} className="grid items-center gap-x-4 gap-y-2 py-2.5 sm:grid-cols-[1fr_auto]">
              <span className="text-[16px]">
                <Rich text={item.text} />
              </span>
              <span role="group" aria-label={item.text} className="flex flex-wrap gap-1.5">
                {bins.map((bin, number) => {
                  const chosen = answer === number
                  const ok = number === item.bin
                  return (
                    <button
                      key={bin}
                      type="button"
                      aria-pressed={chosen}
                      onClick={() => setAnswers({ ...answers, [index]: number })}
                      className={cx(
                        'inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-[15px] font-medium transition-colors duration-150',
                        !chosen && 'border-line bg-paper hover:border-ink-3 hover:bg-sunken',
                        chosen && (ok ? 'border-ok bg-ok-soft text-ok' : 'border-bad bg-bad-soft text-bad'),
                      )}
                    >
                      {chosen && (ok ? <Check aria-hidden className="size-4" /> : <X aria-hidden className="size-4" />)}
                      {bin}
                    </button>
                  )
                })}
              </span>
              {answer !== undefined && (
                <p className="text-[15px] text-ink-2 sm:col-span-2">
                  <Rich text={item.why} />
                </p>
              )}
            </li>
          )
        })}
      </ul>
      <p role="status" className="mt-3 text-[15px] text-ink-2">
        {right === items.length ? 'Всё на своих местах.' : `На месте: ${right} из ${items.length}`}
      </p>
    </Exercise>
  )
}

/** Найти нужную строку среди похожих. */
export function PickBlock({ ask, title, lines, right, why }: Of<'pick'>) {
  const [chosen, setChosen] = useState<number | null>(null)
  return (
    <Exercise ask={ask}>
      <div className="overflow-hidden rounded-lg border border-line">
        <p className="border-b border-line bg-sunken px-3 py-1.5 text-sm text-ink-2">{title}</p>
        <ul className="divide-y divide-line">
          {lines.map((line, index) => (
            <li key={index}>
              <button
                type="button"
                aria-pressed={chosen === index}
                onClick={() => setChosen(index)}
                className={cx('w-full overflow-x-auto px-3 py-2 text-left font-mono text-[14px] whitespace-pre-wrap transition-colors duration-150', chosen === index ? (index === right ? 'bg-ok-soft' : 'bg-bad-soft') : 'hover:bg-sunken')}
              >
                {line}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div aria-live="polite" className="mt-3 empty:hidden">
        {chosen !== null &&
          (chosen === right ? (
            <Verdict ok>
              <Rich text={why} />
            </Verdict>
          ) : (
            <Verdict ok={false}>Посмотри ещё раз, что в этой строке говорит о причине.</Verdict>
          ))}
      </div>
    </Exercise>
  )
}

/** Карточки «вопрос - ответ»: сначала ответь сам, потом открой. */
export function CardsBlock({ items }: Of<'cards'>) {
  return (
    <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-paper">
      {items.map((item) => (
        <details key={item.front} className="group">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-4 py-3 font-medium transition-colors duration-150 hover:bg-sunken [&::-webkit-details-marker]:hidden">
            <span>
              <Rich text={item.front} />
            </span>
            <ChevronDown aria-hidden className="mt-1 size-4.5 shrink-0 text-ink-3 transition-transform duration-150 group-open:rotate-180" />
          </summary>
          <p className="max-w-[72ch] px-4 pb-4">
            <Rich text={item.back} />
          </p>
        </details>
      ))}
    </div>
  )
}
