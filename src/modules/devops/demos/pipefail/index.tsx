import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Minus, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Rich, Segmented } from '@/shared/ui'
import { guardLine, runScript, scriptOf, verdict, WIRINGS, type Guards, type LineState, type Wiring } from './logic'

const SWITCHES: readonly { id: keyof Guards; flag: string; text: string }[] = [
  { id: 'e', flag: 'set -e', text: 'встать на первой ошибке' },
  { id: 'pipefail', flag: 'set -o pipefail', text: 'труба падает целиком' },
]
const LOOK: Record<LineState, { Icon: LucideIcon; word: string; tone: string }> = {
  ok: { Icon: Check, word: 'выполнена', tone: 'text-ok' },
  failed: { Icon: X, word: 'упала', tone: 'text-bad' },
  skipped: { Icon: Minus, word: 'не дошло', tone: 'text-ink-3' },
}

/** Четыре строки скрипта, вторая падает: ученик включает предохранители и смотрит, что успеет сделаться. */
export default function Pipefail() {
  const [wiring, setWiring] = useState<Wiring>('pipe')
  const [guards, setGuards] = useState<Guards>({ e: true, pipefail: false })
  const result = runScript(wiring, guards)
  const run = `${wiring} ${guardLine(guards)}`
  const said = result.lines[3] === 'ok'
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 text-[15px]">
        <div>
          <p className="mb-1 font-medium">Предохранители</p>
          <div className="flex flex-wrap gap-1.5">
            {SWITCHES.map(({ id, flag, text }) => (
              <button
                key={id}
                type="button"
                role="switch"
                aria-checked={guards[id]}
                aria-label={`${flag}: ${text}`}
                onClick={() => setGuards({ ...guards, [id]: !guards[id] })}
                className={cx('flex min-h-11 items-center gap-2.5 rounded-lg border-2 px-3 py-1 text-left transition-colors duration-150', guards[id] ? 'border-ink bg-ink text-white' : 'border-line bg-paper text-ink-2 hover:border-ink-3')}
              >
                <span aria-hidden className={cx('grid size-4.5 shrink-0 place-items-center rounded border-2', guards[id] ? 'border-white bg-white text-ink' : 'border-ink-3')}>
                  {guards[id] && <Check className="size-3.5" strokeWidth={3.5} />}
                </span>
                <span className="leading-tight">
                  <span className="block font-mono text-[14px] font-semibold">{flag}</span>
                  <span className={cx('block text-[14px]', guards[id] ? 'text-steel' : 'text-ink-2')}>{text}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1 font-medium">Вторая строка написана</p>
          <Segmented label="Вторая строка написана" options={WIRINGS.map(({ id, title }) => ({ value: id, label: title }))} value={wiring} onChange={setWiring} />
        </div>
      </div>

      <div className="grid gap-5 min-[720px]:grid-cols-[minmax(0,1fr)_minmax(0,310px)]">
        <div>
          <p className="font-mono text-[14px] leading-6 text-ink-2">
            #!/bin/bash
            <br />
            {guardLine(guards)}
          </p>
          <ol className="mt-1.5 divide-y divide-line border-y border-line">
            {scriptOf(wiring).map((line, index) => {
              const { Icon, word, tone } = LOOK[result.lines[index]!]
              return (
                <li key={index} className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-x-2.5 py-2">
                  <motion.span key={run} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 + index * 0.14, duration: 0.18 }} className={tone}>
                    <Icon aria-hidden className="size-5" strokeWidth={2.75} />
                  </motion.span>
                  <span className={cx('font-mono text-[14px] [overflow-wrap:anywhere]', result.lines[index] === 'skipped' && 'text-ink-3')}>{line}</span>
                  <span className={cx('text-right text-[14px]', tone)}>{word}</span>
                </li>
              )
            })}
          </ol>
          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
            <dt className="font-mono text-[14px]">old.sql.gz</dt>
            <dd className={result.oldKept ? 'font-medium text-ok' : 'font-medium text-bad'}>{result.oldKept ? 'вчерашняя копия, цела' : 'вчерашняя копия, стёрта'}</dd>
            <dt className="font-mono text-[14px]">{result.fresh.name}</dt>
            <dd>
              {result.fresh.bytes} байт, <span className="text-ink-2">{result.fresh.bytes === 0 ? 'пустой файл' : 'сжатая пустота'}</span>
            </dd>
          </dl>
        </div>

        <div className="self-start rounded-lg bg-ink px-4 py-3 font-mono text-[14px] leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap text-white">
          <p>
            <span className="text-steel">$</span> ./backup.sh
          </p>
          <p className="text-steel max-sm:line-clamp-2">pg_dump: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: No such file or directory</p>
          {said && <p>Копия готова</p>}
          <p>
            <span className="text-steel">$</span> echo $?
          </p>
          <motion.p key={run} initial={{ color: '#ffd21e' }} animate={{ color: '#ffffff' }} transition={{ delay: 0.6, duration: 0.8 }} className="text-[20px] font-semibold">
            {result.code}
          </motion.p>
        </div>
      </div>

      <p role="status" className="min-h-[4.8em] max-w-[68ch] text-[16px] sm:min-h-[3.2em]">
        <Rich text={verdict(wiring, guards)} />
      </p>
    </div>
  )
}
