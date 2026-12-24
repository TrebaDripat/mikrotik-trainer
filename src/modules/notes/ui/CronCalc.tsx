import { useEffect, useState, type ClipboardEvent } from 'react'
import { TriangleAlert } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Panel, Rich } from '@/shared/ui'
import { cronInWords, cronTrap, FIELDS, nextRuns, parseCron, runLabel, splitLine, wallClock } from '../logic/cron'
import { patchNotes, useNotes } from '../store'
import { CommandLine } from './CommandLine'

const READY: { line: string; label: string }[] = [
  { line: '*/5 * * * *', label: 'каждые 5 минут' },
  { line: '0 * * * *', label: 'каждый час' },
  { line: '0 3 * * *', label: 'ночью' },
  { line: '0 9 * * 1-5', label: 'по будням' },
  { line: '0 4 * * 0', label: 'раз в неделю' },
  { line: '0 0 1 * *', label: 'раз в месяц' },
]

/** Расписание cron: пять полей, что они значат словами и когда это сработает. */
export function CronCalc() {
  const fields = useNotes((s) => s.cron)
  // Шпаргалка бывает открыта весь день: ближайшие запуски должны оставаться ближайшими.
  const [now, setNow] = useState(() => wallClock(new Date()))
  useEffect(() => {
    const timer = setInterval(() => setNow(wallClock(new Date())), 20_000)
    return () => clearInterval(timer)
  }, [])

  const cron = parseCron(fields)
  const bad = 'wrong' in cron ? cron.wrong : null
  const runs = 'wrong' in cron ? [] : nextRuns(cron, now)
  const trap = 'wrong' in cron ? null : cronTrap(cron, fields)

  // Вставили строку crontab целиком: раскладываем по полям, команда в хвосте не мешает.
  const onPaste = (event: ClipboardEvent) => {
    const split = splitLine(event.clipboardData.getData('text'))
    if (!split) return
    event.preventDefault()
    patchNotes({ cron: split })
  }

  return (
    <Panel aria-labelledby="calc-cron" className="p-4 sm:p-5">
      <h2 id="calc-cron" className="flex min-h-11 items-center text-xl font-semibold">
        Расписание cron
      </h2>
      <div className="mt-3 grid grid-cols-5 gap-1.5" onPaste={onPaste}>
        {FIELDS.map(({ title }, index) => (
          <label key={title} className="flex min-w-0 flex-col justify-end text-center">
            <span className="text-sm leading-tight text-ink-2">{title}</span>
            <input
              value={fields[index]}
              onChange={(event) => patchNotes({ cron: fields.map((field, at) => (at === index ? event.target.value.replace(/\s/g, '') : field)) })}
              onFocus={(event) => event.target.select()}
              aria-invalid={bad === index}
              spellCheck={false}
              autoComplete="off"
              className="mt-1 h-11 w-full min-w-0 rounded-lg border border-line bg-paper px-1 text-center font-mono text-[17px] hover:border-ink-3 aria-invalid:border-bad aria-invalid:bg-bad-soft"
            />
          </label>
        ))}
      </div>
      <div role="status" className="mt-3 min-h-14 text-[17px] leading-snug">
        {'wrong' in cron ? (
          <p className="text-bad">
            Поле «{FIELDS[cron.wrong]!.title}» cron не примет: {FIELDS[cron.wrong]!.range}. <Rich text="Ещё можно `*`, `1-5`, `1,15` и `*/10`." />
          </p>
        ) : (
          <p className="font-semibold">{cronInWords(cron)}</p>
        )}
      </div>
      {trap && (
        <p className="mb-2 flex gap-2 text-[15px] leading-relaxed text-ink-2">
          <TriangleAlert aria-hidden className="mt-1 size-4 shrink-0 text-bad" />
          <span>
            <Rich text={trap} />
          </span>
        </p>
      )}
      <div className={cx('min-h-39', bad !== null && 'invisible')}>
        <h3 className="text-[15px] font-semibold text-ink-2">Ближайшие запуски</h3>
        {runs.length > 0 ? (
          <ol className="mt-1 text-[16px] leading-[1.6] tabular-nums">
            {runs.map((run) => (
              <li key={run}>{runLabel(run, now)}</li>
            ))}
          </ol>
        ) : (
          <p className="mt-1 text-[16px]">Никогда: такого дня в календаре нет.</p>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {READY.map(({ line, label }) => (
          <Button key={line} size="sm" className="min-h-9" aria-pressed={line === fields.join(' ')} look={line === fields.join(' ') ? 'primary' : 'secondary'} onClick={() => patchNotes({ cron: line.split(' ') })}>
            {label}
          </Button>
        ))}
      </div>
      <div className="mt-3">
        <CommandLine run={`${fields.join(' ')} «что запускать=/usr/local/bin/backup.sh» >> /var/log/shop-backup.log 2>&1`} prompt={false} />
      </div>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
        <Rich text="Эту строку вписывают через `crontab -e`. Хвост `>>` складывает ответы скрипта в журнал: иначе они пропадут. Время здесь по этому компьютеру, а сервер считает по своему, часто по UTC: проверь `timedatectl`." />
      </p>
    </Panel>
  )
}
