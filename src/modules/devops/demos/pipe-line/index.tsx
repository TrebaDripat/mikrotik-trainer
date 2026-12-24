import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Plus, RotateCcw, Unplug } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Button, Rich } from '@/shared/ui'
import { commandLine, flow, LOG, said, STAGES } from './logic'

const lines = (count: number) => `${count} ${plural(count, 'строка', 'строки', 'строк')}`
/** С этого места видно, зачем в трубе стоит первый sort. */
const UNIQ = STAGES.findIndex(({ id }) => id === 'uniq') + 1

/** Строка журнала: код ответа выделен, число повторов тоже. */
function LogText({ text }: { text: string }) {
  const [, body = text, code] = /^(.* )(\d{3})$/.exec(text) ?? []
  const [, count, rest] = /^( +\d+)( .*)$/.exec(text) ?? []
  if (count) return <><b className="font-semibold">{count}</b><span className="text-steel">{rest}</span></>
  if (!code) return text
  return <><span className="text-steel">{body}</span><b className={cx('font-semibold', code === '502' ? 'text-bad-soft' : 'text-steel')}>{code}</b></>
}

/** Команды подключаются к трубе по одной; строки, которые не прошли, уезжают с экрана. */
export default function PipeLine() {
  const [count, setCount] = useState(1)
  const [noSort, setNoSort] = useState(false)
  const rows = flow(count, noSort)

  const connect = (to: number) => {
    setCount(to)
    if (to < UNIQ) setNoSort(false)
  }

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap items-start gap-y-2" aria-label="Команды в трубе">
        {STAGES.map(({ id, command }, index) => {
          const on = index < count
          const next = index === count
          const pulled = noSort && id === 'sort'
          return (
            <li key={id} className="flex items-start">
              {index > 0 && (
                <span aria-hidden className={cx('w-5 pt-1.5 text-center font-mono text-[17px] font-semibold', on ? 'text-ink' : 'text-steel')}>
                  |
                </span>
              )}
              <span className="text-center">
                <button
                  type="button"
                  aria-pressed={on && !pulled}
                  aria-label={`${command}: ${pulled ? 'выдернута' : on ? 'в трубе' : 'подключить'}`}
                  onClick={() => connect(index + 1)}
                  className={cx(
                    'inline-flex h-9 items-center gap-1 rounded-lg px-2.5 font-mono text-[14px] font-medium whitespace-nowrap transition-colors duration-150',
                    pulled ? 'border border-dashed border-bad text-bad line-through' : on ? 'bg-ink text-white hover:bg-ink-2' : next ? 'bg-tape text-ink' : 'border border-dashed border-steel text-ink-2 hover:border-ink-3 hover:bg-sunken',
                  )}
                >
                  {next && <Plus aria-hidden className="size-4" strokeWidth={2.5} />}
                  {command}
                </button>
                <span className="block h-5 text-[13px] text-ink-2 tabular-nums">{on && !pulled && lines(flow(index + 1, noSort).length)}</span>
              </span>
            </li>
          )
        })}
      </ol>

      <div className="grid gap-4 min-[720px]:grid-cols-[minmax(0,1fr)_minmax(0,270px)]">
        <div className="overflow-hidden rounded-lg bg-ink px-3 py-2.5 font-mono text-[13px] leading-[22px] text-white sm:px-4 sm:text-[14px]">
          <p className="min-h-11 [overflow-wrap:anywhere] whitespace-pre-wrap">
            <span className="text-steel">$ </span>
            {commandLine(count, noSort)}
          </p>
          <ul className="relative h-[264px]" aria-label="Что вытекает из трубы">
            <AnimatePresence initial={false} mode="popLayout">
              {rows.map(({ key, text }) => (
                <motion.li key={key} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.35 }} className="whitespace-pre">
                  <LogText text={text} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </div>

        {/* На телефоне пояснение стоит рядом с командами: журнал под ним укорачивается, а текст остаётся на виду. */}
        <div className="space-y-3 max-[719px]:order-first">
          <p className="text-[15px] text-ink-2">
            На экран вытекло <b className="font-semibold text-ink tabular-nums">{lines(rows.length)}</b> из {LOG.length}
          </p>
          <p role="status" className="min-h-[4.5em] text-[16px] min-[720px]:min-h-[9em]">
            <Rich text={said(count, noSort)} />
          </p>
          <div className="flex min-h-9 flex-wrap gap-2">
            {count >= UNIQ && (
              <Button size="sm" className="min-h-9" look={noSort ? 'primary' : 'secondary'} onClick={() => setNoSort(!noSort)}>
                <Unplug aria-hidden className="size-4" />
                {noSort ? 'Вернуть первый sort' : 'Выдернуть первый sort'}
              </Button>
            )}
            {count > 1 && (
              <Button size="sm" look="ghost" className="min-h-9" onClick={() => connect(1)}>
                <RotateCcw aria-hidden className="size-4" />
                Сначала
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
