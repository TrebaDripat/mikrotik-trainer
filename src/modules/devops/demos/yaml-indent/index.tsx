import { useState, type KeyboardEvent } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Braces, FileText, OctagonX, RotateCcw } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { FILE_NAME, LINES, MAX_INDENT, read, RIGHT, textOf, toJson, verdict } from './logic'

/** Файл слева, понятое программой справа: ученик двигает строку на пробел и видит, куда она попала. */
export default function YamlIndent() {
  const [indents, setIndents] = useState<readonly number[]>(RIGHT)
  /** Строка, которую двигают. Сначала порт базы: с него начинается беда из урока. */
  const [chosen, setChosen] = useState(4)
  const reading = read(indents)
  const { text } = verdict(indents)
  const state = indents.join(' ')

  const shift = (line: number, by: number) => setIndents(indents.map((indent, at) => (at === line ? Math.min(MAX_INDENT, Math.max(0, indent + by)) : indent)))
  const onKey = (event: KeyboardEvent, line: number) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    setChosen(line)
    shift(line, event.key === 'ArrowLeft' ? -1 : 1)
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-5 min-[640px]:grid-cols-2">
        <div className="min-w-0">
          <h4 className="mb-1.5 flex items-center gap-2 text-[15px] font-semibold">
            <FileText aria-hidden className="size-4.5 text-ink-2" />
            <span className="font-mono text-[14px]">{FILE_NAME}</span>
          </h4>
          <ol className="overflow-hidden rounded-lg border border-line">
            {LINES.map((line, at) => {
              const here = at === chosen
              const failed = !reading.ok && reading.failure.line === at + 1
              return (
                <li key={at}>
                  <button
                    type="button"
                    aria-pressed={here}
                    aria-label={`Строка ${at + 1}: ${textOf(line)}, пробелов слева ${indents[at]}`}
                    onClick={() => setChosen(at)}
                    onKeyDown={(event) => onKey(event, at)}
                    className={cx('flex h-9 w-full items-center gap-3 px-3 text-left font-mono text-[14px] whitespace-pre transition-colors duration-150', here ? 'bg-tape' : failed ? 'bg-bad-soft' : 'hover:bg-sunken')}
                  >
                    <span aria-hidden className={cx('w-3 shrink-0 text-right', here ? 'text-ink-2' : failed ? 'font-semibold text-bad' : 'text-ink-3')}>
                      {at + 1}
                    </span>
                    <span aria-hidden>
                      <span className={here ? 'text-ink-2' : 'text-steel'}>{'·'.repeat(indents[at]!)}</span>
                      {textOf(line)}
                    </span>
                    {failed && <OctagonX aria-hidden className="ml-auto size-4.5 shrink-0 text-bad" />}
                  </button>
                </li>
              )
            })}
          </ol>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <Button onClick={() => shift(chosen, -1)} disabled={indents[chosen] === 0}>
              <ArrowLeft aria-hidden className="size-4" />
              Левее
            </Button>
            <Button onClick={() => shift(chosen, 1)} disabled={indents[chosen] === MAX_INDENT}>
              Правее
              <ArrowRight aria-hidden className="size-4" />
            </Button>
            <Button look="ghost" className="px-3" onClick={() => setIndents(RIGHT)} disabled={state === RIGHT.join(' ')}>
              <RotateCcw aria-hidden className="size-4" />
              Как было
            </Button>
          </div>
        </div>

        <div className="min-w-0">
          <h4 className="mb-1.5 flex items-center gap-2 text-[15px] font-semibold">
            <Braces aria-hidden className="size-4.5 text-ink-2" />
            Что поняла программа
          </h4>
          <motion.div key={state} initial={{ opacity: 0.35 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="min-h-[290px] rounded-lg bg-ink py-3 font-mono text-[14px] leading-[25px] text-white">
            {reading.ok ? (
              toJson(reading.root).map((line, index) => (
                <p key={index} className={cx('px-4 [overflow-wrap:anywhere] whitespace-pre-wrap', line.from === chosen && 'bg-tape text-ink')}>
                  {line.text}
                </p>
              ))
            ) : (
              <>
                <p className="mb-2 flex items-center gap-2 px-4 font-sans text-[15px] font-semibold">
                  <OctagonX aria-hidden className="size-4.5 shrink-0" />
                  Файл не прочитан
                </p>
                {reading.failure.message.map((line, index) => (
                  <p key={index} className="px-4 [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {line}
                  </p>
                ))}
              </>
            )}
          </motion.div>
        </div>
      </div>
      <p role="status" className="min-h-[4.8em] max-w-[72ch] text-[16px] sm:min-h-[3.2em]">
        <Rich text={text} />
      </p>
    </div>
  )
}
