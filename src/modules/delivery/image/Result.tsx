import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Check, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Rich } from '@/shared/ui'
import { SLIM, type Build } from './build'
import type { LogLine } from './log'
import { explain, extras, sizeText, timeText } from './texts'

/** Вся полоса - полтора гигабайта: при таком масштабе видно, как образ худеет. */
const SCALE = 1500
const LIMIT = 200
const share = (mb: number) => `${(mb / SCALE) * 100}%`

interface ResultProps {
  /** Итог последней сборки. Пусто - на этом стенде ещё не собирали. */
  last: Build | null
  before: { seconds: number; size: number } | null
  /** Сколько секунд прошло, если сборка ещё идёт. */
  running: number | null
  /** Рецепт меняли после сборки: что изменится, если собрать ещё раз. */
  forecast: string | null
}

/** Итог сборки: секунды, мегабайты, запустилась ли программа и почему вышло именно так. */
export function Result({ last, before, running, forecast }: ResultProps) {
  const busy = running !== null
  const ready = last && !busy ? last : null
  const waste = ready ? extras(ready) : []
  return (
    <div className="space-y-2.5">
      <dl className="flex flex-wrap items-end gap-x-8 gap-y-2">
        <Figure title="Время сборки" value={busy ? timeText(running) : last ? timeText(last.seconds) : '—'} was={ready && before && before.seconds !== ready.seconds ? timeText(before.seconds) : null} />
        <Figure title="Размер образа" value={ready ? (ready.fault ? 'образа нет' : sizeText(ready.size)) : '—'} was={ready && !ready.fault && before && before.size > 0 && before.size !== ready.size ? sizeText(before.size) : null} />
        <div>
          <dt className="text-sm text-ink-2">Программа внутри</dt>
          <dd className="flex min-h-8 items-center gap-1.5 text-[17px] font-semibold">
            {ready?.run ? (
              <>
                {ready.run.ok ? <Check aria-hidden className="size-5 text-ok" strokeWidth={2.5} /> : <X aria-hidden className="size-5 text-bad" strokeWidth={2.5} />}
                {ready.run.ok ? 'запускается' : 'не запускается'}
              </>
            ) : (
              <span className="text-ink-3">—</span>
            )}
          </dd>
        </div>
      </dl>

      <div>
        <div aria-hidden className="relative h-7 overflow-hidden rounded-md bg-sunken ring-1 ring-line ring-inset">
          {ready && !ready.fault && (
            <motion.div initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.5, ease: 'easeOut' }} className="flex h-full origin-left">
              <span className="bg-ink-3" style={{ width: share(SLIM) }} />
              <span className="bg-lan" style={{ width: share(ready.useful - SLIM) }} />
              <span className="border-y border-r border-bad/50 bg-bad-soft" style={{ width: share(ready.size - ready.useful) }} />
            </motion.div>
          )}
          <span className="absolute inset-y-0 border-l-2 border-dashed border-ink" style={{ left: share(LIMIT) }} />
        </div>
        <p className="mt-1 flex flex-wrap gap-x-4 text-[13px] text-ink-2">
          <Key className="bg-ink-3">система и Python</Key>
          <Key className="bg-lan">библиотеки и код</Key>
          <Key className="border border-bad/60 bg-bad-soft">лишнее{ready && !ready.fault && `: ${waste.length > 0 ? sizeText(ready.size - ready.useful) : 'ничего'}`}</Key>
          <span>пунктир — {LIMIT} МБ</span>
        </p>
      </div>

      <div role="status" className="min-h-12 max-w-[78ch] space-y-1 text-[16px]">
        {busy ? (
          <p className="text-ink-2">Docker идёт по строкам сверху вниз. Первая, которая изменилась, тянет за собой все нижние.</p>
        ) : forecast ? (
          <p>
            <Rich text={forecast} />
          </p>
        ) : (
          ready && (
            <>
              <p>
                <Rich text={explain(ready)} />
              </p>
              {waste.length === 0 && ready.run?.ok && (
                <p>
                  <Rich text="Лишнего в образе нет. Так и работает [[multi-stage|сборка в два этапа]]: компилятор остался в первом, а в образ скопированы только готовые библиотеки." />
                </p>
              )}
              {waste.length > 0 && (
                <p>
                  Лишнее в образе:{' '}
                  {waste.map((item, index) => (
                    <span key={item.text}>
                      {index > 0 && '; '}
                      <Rich text={item.text} /> — {sizeText(item.size)}
                    </span>
                  ))}
                  .
                </p>
              )}
            </>
          )
        )}
      </div>
    </div>
  )
}

const Figure = ({ title, value, was }: { title: string; value: string; was: string | null }) => (
  <div>
    <dt className="text-sm text-ink-2">{title}</dt>
    <dd className="flex min-h-8 items-baseline gap-2">
      <span className="text-2xl leading-8 font-semibold tabular-nums">{value}</span>
      {was && <span className="text-[15px] text-ink-2 tabular-nums">было {was}</span>}
    </dd>
  </div>
)

const Key = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5">
    <span aria-hidden className={cx('size-3 rounded-[3px]', className)} />
    {children}
  </span>
)

const TONE: Record<NonNullable<LogLine['tone']>, string> = { in: 'text-white', cached: 'text-[#74d79f]', bad: 'text-[#ff9d94]' }

/** То же самое словами Docker: слева строка, справа секунды. */
export function LogView({ lines }: { lines: LogLine[] }) {
  return (
    <section aria-label="Ответ docker build" className="overflow-hidden rounded-xl bg-ink text-[#d8e2e7]">
      <h3 className="border-b border-white/12 px-4 py-2 font-mono text-[14px] text-steel">docker build</h3>
      <div className="px-4 py-3 font-mono text-[13px] leading-[1.55] [font-variant-ligatures:none]">
        {lines.map((line, index) => (
          <p key={index} className={cx('flex justify-between gap-4', line.tone && TONE[line.tone], line.tone === 'in' && index > 0 && 'mt-3')}>
            <span className="min-w-0 [overflow-wrap:anywhere] whitespace-pre-wrap">{line.text}</span>
            {line.time && <span className="shrink-0 text-steel">{line.time}</span>}
          </p>
        ))}
      </div>
    </section>
  )
}
