import { useId, useState } from 'react'
import { motion } from 'framer-motion'
import { CalendarClock } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { FIELDS, nextRuns, parse, remark, stamp, words } from './logic'

/** Часы учебного сервера: вторник, 16 марта 2027, 10:15 UTC. */
const NOW = Date.UTC(2027, 2, 16, 10, 15)
const SHOWN = 5
const PRESETS = [
  { title: 'Ночью в три', line: '0 3 * * *' },
  { title: 'Звёздочка вместо нуля', line: '* 3 * * *' },
  { title: 'Каждые пять минут', line: '*/5 * * * *' },
  { title: 'По будням в девять', line: '0 9 * * 1-5' },
  { title: 'Первого числа', line: '0 0 1 * *' },
  { title: '13-е и пятница', line: '0 0 13 * 5' },
]

/** Пять полей расписания: ученик меняет их и сразу читает, что вышло, словами и датами. */
export default function CronClock() {
  const [fields, setFields] = useState<string[]>(() => PRESETS[0]!.line.split(' '))
  const id = useId()
  const parsed = parse(fields)
  const runs = parsed.ok ? nextRuns(parsed.schedule, NOW, SHOWN) : []
  const line = fields.join(' ')
  return (
    <div className="grid gap-x-7 gap-y-4 min-[720px]:grid-cols-[minmax(0,1fr)_minmax(0,230px)]">
      <div className="min-w-0 space-y-4">
        <div className="grid max-w-lg grid-cols-5 gap-1.5 sm:gap-2.5">
          {FIELDS.map((info, index) => {
            const wrong = !parsed.ok && parsed.field.id === info.id
            return (
              <div key={info.id} className="flex min-w-0 flex-col text-center">
                <input
                  id={`${id}-${info.id}`}
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={wrong}
                  value={fields[index]}
                  onChange={(event) => setFields(fields.map((old, at) => (at === index ? event.target.value.replace(/\s/g, '') : old)))}
                  className={cx('h-12 w-full rounded-lg border-2 bg-paper px-1 text-center font-mono text-[18px] font-semibold sm:text-[20px]', wrong ? 'border-bad bg-bad-soft' : 'border-line hover:border-ink-3')}
                />
                <label htmlFor={`${id}-${info.id}`} className="mt-1 text-[14px] leading-tight text-ink-2">
                  {info.title}
                </label>
              </div>
            )
          })}
        </div>
        <div aria-live="polite" className="min-h-[7.5em] space-y-1.5 sm:min-h-[6.4em]">
          {parsed.ok ? (
            <>
              <motion.p key={line} initial={{ opacity: 0.2 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="text-[20px] leading-snug font-semibold">
                {words(parsed.schedule)}
              </motion.p>
              <p className="text-[16px]">
                <Rich text={remark(parsed.schedule, runs.length)} />
              </p>
            </>
          ) : (
            <>
              <p className="text-[20px] leading-snug font-semibold text-bad">Так cron не поймёт</p>
              <p className="text-[16px]">
                <Rich text={`Сохранить расписание не даст, ответит \`${parsed.field.bad}\`. ${parsed.field.hint}`} />
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <Button key={preset.line} size="sm" className="min-h-9" aria-pressed={preset.line === line} look={preset.line === line ? 'primary' : 'secondary'} onClick={() => setFields(preset.line.split(' '))}>
              {preset.title}
            </Button>
          ))}
        </div>
      </div>

      <section aria-label="Ближайшие запуски">
        <h4 className="flex items-center gap-2 text-[15px] font-semibold">
          <CalendarClock aria-hidden className="size-4.5 text-ink-2" />
          Ближайшие запуски
        </h4>
        <p className="mt-0.5 text-[14px] text-ink-2">На сервере вт, 16 марта, 10:15</p>
        <ol className="mt-2 min-h-[185px] border-t border-line text-[15px] tabular-nums">
          {runs.map((run, index) => {
            const { day, time } = stamp(run, NOW)
            return (
              <motion.li key={run} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * 0.04, duration: 0.16 }} className="flex justify-between gap-3 border-b border-line py-[7px]">
                <span>{day}</span>
                <span className="font-mono font-semibold">{time}</span>
              </motion.li>
            )
          })}
          {runs.length === 0 && <li className="py-2 text-ink-2">Ни одного.</li>}
        </ol>
      </section>
    </div>
  )
}
