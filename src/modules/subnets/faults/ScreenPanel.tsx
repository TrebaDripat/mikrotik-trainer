import { CircleCheck, CircleX } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Panel } from '@/shared/ui'
import { CHECKS, type CheckId, type FaultId } from '../logic/faults'
import { CHECK_TEXT, SCREEN } from '../texts/faults'

/** Что видит человек за компьютером: две проверки рядом, чтобы разница бросалась в глаза. */
export function ScreenPanel({ fault, finished }: { fault: FaultId; finished: Record<CheckId, boolean> }) {
  return (
    <Panel className="overflow-hidden">
      <h3 className="px-5 pt-4 text-xl font-semibold">Что видно на экране компьютера</h3>
      <div className="mt-3 grid divide-line max-md:divide-y md:grid-cols-2 md:divide-x">
        {CHECKS.map((check) => {
          const screen = SCREEN[fault][check]
          const ready = finished[check]
          const Icon = screen.ok ? CircleCheck : CircleX
          return (
            <section key={check} aria-label={CHECK_TEXT[check].button} className="min-h-52 px-5 pt-3 pb-5">
              <p className={cx('flex items-center gap-2 text-[17px] font-semibold', !ready ? 'text-ink-3' : screen.ok ? 'text-ok' : 'text-bad')}>
                {ready && <Icon aria-hidden className="size-6 shrink-0" />}
                {CHECK_TEXT[check].button}: {!ready ? 'пакет в пути' : screen.ok ? 'работает' : 'не работает'}
              </p>
              {ready && (
                <div role="status">
                  {screen.browser && <p className="mt-2 text-[15px]">Браузер: {screen.browser}.</p>}
                  <p className="mt-2 text-sm text-ink-2">{check === 'ping' ? 'Windows отвечает на ping:' : 'А ping по имени отвечает:'}</p>
                  <p lang="en" className="mt-1 rounded-md bg-ink px-3 py-2 font-mono text-sm leading-relaxed break-words text-white">
                    {screen.windows.map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                  </p>
                  <p className="mt-2 text-[15px]">{screen.meaning}</p>
                </div>
              )}
            </section>
          )
        })}
      </div>
    </Panel>
  )
}
