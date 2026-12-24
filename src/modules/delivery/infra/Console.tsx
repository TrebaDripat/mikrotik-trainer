import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { CircleCheck, FastForward, TriangleAlert, UserRound } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import type { Line } from './plan'
import type { Advice } from './texts'

const TONE: Record<NonNullable<Line['tone']>, string> = {
  in: 'text-white', add: 'text-[#74d79f]', change: 'text-[#f3cf76]', remove: 'text-[#ff9d94]', strong: 'font-semibold text-white', dim: 'text-steel', bad: 'font-semibold text-[#ff9d94]', good: 'font-semibold text-[#74d79f]',
}

interface ConsoleProps {
  lines: Line[]
  /** Какую команду разумно нажать следующей: она тёмная. */
  next: 'plan' | 'apply'
  /** Terraform ждёт ответа. */
  asking: boolean
  busy: boolean
  /** Ответ yes удалит базу: кнопка об этом предупреждает. */
  danger: boolean
  onPlan: () => void
  onApply: () => void
  onAnswer: (yes: boolean) => void
  onSkip: () => void
}

/** Экран Terraform: две команды кнопками и ответ настоящими словами. */
export function Console({ lines, next, asking, busy, danger, onPlan, onApply, onAnswer, onSkip }: ConsoleProps) {
  const screen = useRef<HTMLDivElement>(null)
  // Главное у Terraform внизу, там итог плана. А если базу пересоздают, то главное - эта строка: её и показываем.
  useLayoutEffect(() => {
    const log = screen.current
    if (!log) return
    const key = danger && !busy ? log.querySelector<HTMLElement>('[data-key]') : null
    log.scrollTop = key ? key.offsetTop - log.offsetTop - 8 : log.scrollHeight
  }, [lines, asking, danger, busy])
  const answer = (yes: boolean) => {
    // Кнопки ответа сейчас исчезнут: фокус остаётся на экране, а не теряется в начале страницы.
    screen.current?.focus({ preventScroll: true })
    onAnswer(yes)
  }
  return (
    <section aria-label="Terraform" className="flex h-84 flex-col overflow-hidden rounded-xl bg-ink text-[#d8e2e7]">
      <header className="flex shrink-0 items-center gap-2 border-b border-white/12 p-2 pl-4">
        <h3 className="mr-auto font-mono text-[14px] text-steel">terraform</h3>
        {busy ? (
          <Dark onClick={onSkip}>
            <FastForward aria-hidden className="size-4" />
            К итогу
          </Dark>
        ) : (
          <>
            <Dark bright={next === 'plan' && !asking} onClick={onPlan}>
              plan
            </Dark>
            <Dark bright={next === 'apply' && !asking} onClick={onApply}>
              apply
            </Dark>
          </>
        )}
      </header>
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- длинный ответ прокручивают и с клавиатуры */}
      <div ref={screen} role="log" aria-label="Ответ Terraform" tabIndex={0} className="min-h-0 flex-1 overflow-y-auto px-4 py-3 font-mono text-[13px] leading-[1.5] [font-variant-ligatures:none] [scrollbar-color:#43535e_transparent] [scrollbar-width:thin]">
        {lines.map((line, index) => (
          <p key={index} data-key={/^  # aws_db_instance.*(replaced|destroyed)$/.test(line.text) || undefined} className={cx('min-h-[1.5em] [overflow-wrap:anywhere] whitespace-pre-wrap', line.tone && TONE[line.tone])}>
            {line.text}
          </p>
        ))}
      </div>
      {asking && (
        <p className="flex shrink-0 items-center gap-2 border-t border-white/12 p-2 pl-4 font-mono text-[13px]">
          <span className="mr-auto font-semibold text-white">Enter a value:</span>
          <Dark bright={!danger} danger={danger} onClick={() => answer(true)}>
            yes
          </Dark>
          <Dark bright={danger} onClick={() => answer(false)}>
            нет
          </Dark>
        </p>
      )}
    </section>
  )
}

const Dark = ({ bright, danger, ...rest }: { bright?: boolean; danger?: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    className={cx(
      'inline-flex h-9 min-w-20 items-center justify-center gap-2 rounded-lg border px-3 font-mono text-[14px] font-semibold transition-colors duration-150',
      danger ? 'border-[#ff9d94] text-[#ff9d94] hover:bg-[#ff9d94]/15' : bright ? 'border-white bg-white text-ink hover:bg-[#d8e2e7]' : 'border-white/35 text-white hover:bg-white/12',
    )}
    {...rest}
  />
)

const ICON = { warn: TriangleAlert, good: CircleCheck }

interface TalkProps {
  advice: Advice
  /** Реплика коллеги, который только что поправил облако. */
  said: string | null
  onAdopt: () => void
  onReturn: () => void
}

/** Что всё это значит, и выбор, если код и облако разошлись. */
export function Talk({ advice, said, onAdopt, onReturn }: TalkProps) {
  const Icon = advice.tone && ICON[advice.tone]
  return (
    <div role="status" className={cx('space-y-2 rounded-xl px-4 py-3 text-[15px]', advice.tone === 'warn' ? 'bg-bad-soft' : advice.tone === 'good' ? 'bg-ok-soft' : 'bg-paper ring-1 ring-line ring-inset')}>
      {said && (
        <p className="flex gap-2.5">
          <UserRound aria-hidden className="mt-0.5 size-4.5 shrink-0 text-ink-2" />
          <span>
            <b className="font-semibold">Илья, разработчик:</b> «{said}»
          </span>
        </p>
      )}
      <p className="flex gap-2.5">
        {Icon && <Icon aria-hidden className={cx('mt-0.5 size-4.5 shrink-0', advice.tone === 'warn' ? 'text-bad' : 'text-ok')} />}
        <span>
          <Rich text={advice.text} />
        </span>
      </p>
      {advice.choice && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={onReturn}>Вернуть как в коде</Button>
          <Button onClick={onAdopt}>Записать правку в код</Button>
        </div>
      )}
    </div>
  )
}
