import { cx } from '@/shared/cx'
import { Panel, Rich } from '@/shared/ui'
import { changeById, type ChangeId } from './changes'
import type { System } from './files'
import { logOf } from './logs'
import { duration, STAGES, travel, type Line, type StageId } from './logic'

/** Чем раскрасить строку журнала: ошибка, удача, команда или слово от тренажёра. */
const TONES: [RegExp, string][] = [
  [/^тренажёр:/, 'font-sans text-[15px] text-[#f3cf76]'],
  [/^(E {3}|FAILED|F821|KeyError|Error:|ERROR:|WRN|Total: [1-9]|={2,} \d+ failed)/, 'text-[#ff9d94]'],
  [/^(All checks passed|INF no leaks|Job succeeded|\w+: готово|={2,} \d+ passed)/, 'text-[#74d79f]'],
  [/^(Run |\$ |> )/, 'text-white'],
]
const toneOf = (line: string) => TONES.find(([test]) => test.test(line))?.[1] ?? 'text-[#c9d6dd]'

/** Цвет экрана покупателя: сломано, снаружи не видно, всё хорошо. */
const SCREEN = { ok: 'text-ok', quiet: 'text-ink', bad: 'text-bad' }

interface JournalProps {
  line: Line
  change: ChangeId
  /** stack - ещё в стопке, ride - едет, done - уже видно, чем кончилось. */
  state: 'stack' | 'ride' | 'done'
  stage: StageId
  system: System
  className?: string
}

/** Что напечатал этап, что поменял Илья и что из этого получили покупатели. */
export function Journal({ line, change, state, stage, system, className }: JournalProps) {
  const { name, title, file, diff, flawed, reached, noticed, cost, hours, screen } = changeById(change)
  const trip = travel(line, change)
  const log = state === 'stack' ? null : logOf(trip, stage, system)
  const { name: stageName } = STAGES[stage]
  const missing = state === 'stack' ? `Правка «${name}» ещё в стопке. Отправь её, и здесь появится журнал.` : line.on[stage] ? 'До этого этапа правка не доехала: её остановили раньше.' : 'Этап выключен. Правка проехала мимо, и её здесь никто не проверил.'
  return (
    <Panel aria-label="Журнал этапа" className={cx('overflow-hidden', className)}>
      <div className="bg-ink text-white">
        <h3 className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-white/15 px-4 py-2 text-[15px]">
          <span className="font-semibold">
            Журнал: {stageName}
            <span className="font-normal text-steel"> — «{name}»</span>
          </span>
          {log && <span className={log.ok ? 'text-[#74d79f]' : 'text-[#ff9d94]'}>{log.ok ? 'прошла' : 'упал с кодом 1'}</span>}
        </h3>
        <pre className="min-h-16 overflow-x-auto px-4 py-3 font-mono text-[13px] leading-5">
          {log ? (
            log.lines.map((text, at) => (
              <span key={at} className={cx('block', toneOf(text))}>
                {text || ' '}
              </span>
            ))
          ) : (
            <span className="font-sans text-[15px] whitespace-normal text-steel">{missing}</span>
          )}
        </pre>
      </div>
      <div className="space-y-4 p-4">
        <p className="max-w-[80ch] text-[15px] leading-relaxed">
          <Rich text={log?.look ?? STAGES[stage].does} />
        </p>
        <div className="grid gap-x-8 gap-y-4 border-t border-line pt-4 min-[700px]:grid-cols-2">
          <section aria-label="Что поменял Илья" className="min-w-0">
            <h4 className="text-[15px] font-semibold">Что поменял Илья</h4>
            <p className="text-[15px] text-ink-2">{title}</p>
            <div className="mt-2 rounded-lg bg-sunken py-2 font-mono text-[13px] leading-5">
              <p className="px-3 text-ink-2">{file}</p>
              {diff.map((row) => (
                <p key={row} className={cx('px-3 [overflow-wrap:anywhere] whitespace-pre-wrap', row.startsWith('+') ? 'bg-ok-soft' : 'bg-bad-soft')}>
                  {row}
                </p>
              ))}
            </div>
          </section>
          <section aria-label="Что увидели покупатели" className="min-w-0">
            <h4 className="text-[15px] font-semibold">Что увидели покупатели</h4>
            {state !== 'done' && <p className="text-[15px] text-ink-2">{state === 'ride' ? 'Пока ничего: правка ещё едет.' : 'Пока ничего: правка не отправлена.'}</p>}
            {state === 'done' && trip.end !== 'shop' && (
              <p className="text-[15px]">
                Ничего. {trip.end === 'caught' ? `Ошибка стоила Илье ${duration(trip.seconds)} ожидания.` : 'Но и новой версии у них нет.'}
              </p>
            )}
            {state === 'done' && trip.end === 'shop' && (
              <>
                <p className="mt-1 flex flex-wrap items-baseline gap-x-3 rounded-lg border border-line px-3 py-1.5">
                  <span className="text-[15px] text-ink-2">{screen.label}</span>
                  <b className={cx('text-[17px] font-semibold', SCREEN[screen.tone])}>{screen.big}</b>
                </p>
                <p className="mt-2 text-[15px]">{reached}</p>
                {flawed && (
                  <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[15px]">
                    <dt className="text-ink-2">Заметили</dt>
                    <dd>{noticed}</dd>
                    <dt className="text-ink-2">Цена</dt>
                    <dd>
                      <b className="font-semibold text-bad">{hours} ч работы</b>: {cost}
                    </dd>
                  </dl>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </Panel>
  )
}
