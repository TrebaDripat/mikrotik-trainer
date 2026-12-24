import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Panel, Segmented } from '@/shared/ui'
import { clockAt, dateAt, dayAt, filterLogs, logsAt, type LogEntry, type Shift } from '../engine'
import type { Incident } from '../types'

const ORDER = ['web', 'api', 'worker', 'db', 'cache', 'kernel']
/** Сколько последних строк показываем: на экране длиннее не прочитать, а браузеру тяжело. */
const LAST = 300

/** На тёмном экране те же цвета служб, но светлее. */
const COLOR: Record<string, string> = { web: 'text-[#93bcff]', api: 'text-[#74d79f]', db: 'text-[#ffb877]' }
const LEVEL: Record<LogEntry['level'], string> = { info: 'text-steel', warning: 'font-semibold text-white', error: 'font-semibold text-[#ff9d94]' }

/** Найденное слово видно в строке: подложка и подчёркивание. */
function Marked({ text, word }: { text: string; word: string }) {
  const parts: ReactNode[] = []
  const needle = word.trim().toLowerCase()
  let from = 0
  for (let at = needle ? text.toLowerCase().indexOf(needle) : -1; at !== -1; at = text.toLowerCase().indexOf(needle, from)) {
    parts.push(text.slice(from, at), <mark key={at} className="rounded-xs bg-white/25 text-white underline underline-offset-2">{text.slice(at, at + needle.length)}</mark>)
    from = at + needle.length
  }
  return (
    <>
      {parts}
      {text.slice(from)}
    </>
  )
}

/**
 * Журналы магазина к этой минуте: выбрать службу, найти слово. Новое внизу, как в `journalctl -f`.
 * memo: указатель на графиках перерисовывает смену на каждый пиксель, а сотни строк от него не зависят.
 */
export const Logs = memo(function Logs({ incident, shift }: { incident: Incident; shift: Shift }) {
  const [service, setService] = useState('all')
  const [word, setWord] = useState('')
  const screen = useRef<HTMLOListElement>(null)
  const { done, now } = shift
  const all = useMemo(() => logsAt(incident, done, now), [incident, done, now])
  const found = useMemo(() => filterLogs(all, service === 'all' ? null : service, word), [all, service, word])
  const shown = found.slice(-LAST)
  const errors = found.filter((entry) => entry.level === 'error').length
  const services = ORDER.filter((name) => incident.logs.some((line) => line.service === name) || incident.signals.some((signal) => signal.of === name))

  useLayoutEffect(() => {
    if (screen.current) screen.current.scrollTop = screen.current.scrollHeight
  }, [found])

  // Журнал перешёл через полночь - дата нужна у каждой строки. Вид как у journalctl: Mar 16.
  const dated = shown.some((entry) => dayAt(incident, entry.t) !== 0)
  const day = (t: number) => (dated ? `${dateAt(incident, t).toLocaleDateString('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' })} ` : '')
  return (
    <Panel aria-label="Журналы" className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <div className="flex items-baseline gap-2.5 max-[1100px]:basis-full">
          <h2 className="text-[17px] font-semibold">Журналы</h2>
          <p role="status" className="text-[14px] text-ink-2 tabular-nums">
            {found.length} {plural(found.length, 'строка', 'строки', 'строк')}
            {errors > 0 && `, ${errors} с ошибкой`}
          </p>
        </div>
        <Segmented label="Чей журнал" options={[{ value: 'all', label: 'Все' }, ...services.map((name) => ({ value: name, label: <span className="font-mono text-[14px]">{name}</span> }))]} value={service} onChange={setService} />
        <label className="flex h-10 min-w-44 flex-1 items-center gap-2 rounded-lg border border-line px-3 focus-within:border-ink">
          <Search aria-hidden className="size-4 shrink-0 text-ink-2" />
          <span className="sr-only">Найти в журналах</span>
          <input type="search" value={word} onChange={(event) => setWord(event.target.value)} placeholder="Найти слово" autoComplete="off" spellCheck={false} className="min-w-0 flex-1 bg-transparent text-[15px] placeholder:text-ink-3 focus-visible:shadow-none focus-visible:outline-none" />
        </label>
      </div>
      {/* Прокрутка своя, поэтому до неё доходит Tab: дальше стрелками. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <ol ref={screen} tabIndex={0} aria-label="Строки журналов" className="h-80 overflow-y-auto bg-ink px-4 py-3 font-mono text-[13.5px] leading-[1.5] text-[#d8e2e7] outline-offset-[-3px] [scrollbar-color:#43535e_transparent] [scrollbar-width:thin]">
        {found.length > LAST && <li className="pb-1 font-sans text-[14px] text-steel">Показаны последние {LAST}. Остальные найдёт поиск.</li>}
        {shown.map((entry) => (
          <li key={entry.key} className="flex flex-wrap gap-x-3 py-px min-[600px]:flex-nowrap">
            <span className="shrink-0 text-steel tabular-nums">
              {day(entry.t)}
              {clockAt(incident, entry.t)}:{String(entry.second).padStart(2, '0')}
            </span>
            <span className={cx('w-[3.8em] shrink-0', COLOR[entry.service])}>{entry.service}</span>
            <span className={cx('w-[4.4em] shrink-0', LEVEL[entry.level])}>{entry.level}</span>
            <span className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere] whitespace-pre-wrap">
              <Marked text={entry.text} word={word} />
            </span>
          </li>
        ))}
        {found.length === 0 && <li className="font-sans text-[15px] text-steel">{word.trim() ? `Строк со словом «${word.trim()}» к этой минуте нет.` : 'Здесь тихо: к этой минуте ни одной строки.'}</li>}
      </ol>
    </Panel>
  )
})
