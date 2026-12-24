import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, ChevronRight, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { CASES } from './data'
import { FRESH, isSolved, open, solvedCount, type Progress } from './logic'

/** Шесть дел: спрашивай, проверяй, называй причину. */
export default function Cases() {
  const [at, setAt] = useState(0)
  const [all, setAll] = useState<Record<string, Progress>>({})
  const file = CASES[at]!
  const progress = all[file.id] ?? FRESH
  const solved = isSolved(file, progress)
  const update = (change: (old: Progress) => Progress) => setAll((old) => ({ ...old, [file.id]: change(old[file.id] ?? FRESH) }))
  const cause = progress.cause === null ? null : file.causes[progress.cause]!

  return (
    <div className="space-y-4">
      <nav aria-label="Дела" className="flex flex-wrap items-center gap-1.5">
        {CASES.map((item, index) => {
          const done = isSolved(item, all[item.id])
          return (
            <button
              key={item.id}
              type="button"
              aria-current={index === at}
              onClick={() => setAt(index)}
              className={cx('inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-[15px] font-medium transition-colors duration-150', index === at ? 'bg-ink text-white' : done ? 'bg-ok-soft text-ok' : 'bg-sunken text-ink-2 ring-1 ring-line ring-inset hover:text-ink')}
            >
              {done && <Check aria-label="раскрыто" className="size-4" />}
              Дело {index + 1}
            </button>
          )
        })}
        <span className="ml-1 text-[15px] text-ink-2 tabular-nums">
          Раскрыто {solvedCount(all)} из {CASES.length}
        </span>
      </nav>

      <div className="max-w-[68ch]">
        <h4 className="text-[18px] font-semibold">{file.title}</h4>
        <p className="mt-1 text-[16px]">
          <span className="text-ink-2">{file.from}:</span> «{file.complaint}».
        </p>
      </div>

      <div className="grid gap-x-8 gap-y-5 min-[720px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section aria-label="Вопросы и проверки">
          <p className="mb-1.5 text-[15px] font-medium">Спроси и проверь</p>
          <ul className="divide-y divide-line border-y border-line">
            {file.checks.map((check, index) => {
              const opened = progress.opened.includes(index)
              return (
                <li key={`${file.id}-${index}`}>
                  <button type="button" aria-expanded={opened} onClick={() => update((old) => open(old, index))} className={cx('flex w-full items-start gap-2 py-2 text-left text-[15px] transition-colors duration-150', opened ? 'cursor-default text-ink-2' : 'font-medium hover:bg-sunken')}>
                    <ChevronRight aria-hidden className={cx('mt-0.5 size-4.5 shrink-0 transition-transform duration-150', opened && 'rotate-90')} />
                    <span>
                      <Rich text={check.ask} />
                    </span>
                  </button>
                  {opened && (
                    <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }} className="pb-2.5 pl-6.5 text-[16px]">
                      <Rich text={check.answer} />
                    </motion.p>
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-label="Причина">
          <p className="mb-1.5 text-[15px] font-medium">Назови причину</p>
          <ul className="space-y-1.5">
            {file.causes.map((item, index) => {
              const chosen = progress.cause === index
              const ok = index === file.right
              return (
                <li key={item.text}>
                  <button
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => !solved && update((old) => ({ ...old, cause: index }))}
                    className={cx('flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-[15px] transition-colors duration-150', !chosen && 'border-line bg-paper', !chosen && !solved && 'hover:border-ink-3 hover:bg-sunken', !chosen && solved && 'cursor-default text-ink-3', chosen && (ok ? 'border-ok bg-ok-soft' : 'border-bad bg-bad-soft'))}
                  >
                    <span className="flex-1">{item.text}</span>
                    {chosen && (ok ? <Check aria-hidden className="mt-0.5 size-4.5 text-ok" /> : <X aria-hidden className="mt-0.5 size-4.5 text-bad" />)}
                  </button>
                </li>
              )
            })}
          </ul>
          <div role="status" className="mt-4 space-y-1.5 text-[16px]">
            {cause === null ? (
              <p className="text-ink-2">{progress.opened.length < 2 ? 'Открой хотя бы две проверки, потом называй причину.' : 'Какая причина объясняет сразу все ответы?'}</p>
            ) : (
              <p>
                <b className={cx('font-semibold', solved ? 'text-ok' : 'text-bad')}>{solved ? 'Верно.' : 'Не то.'}</b> <Rich text={cause.why} />
              </p>
            )}
            {solved && (
              <>
                <p>
                  <b className="font-semibold">Починить.</b> <Rich text={file.fix} />
                </p>
                <p>
                  <b className="font-semibold">Чтобы не повторилось.</b> <Rich text={file.prevent} />
                </p>
                {at < CASES.length - 1 && (
                  <Button size="sm" className="mt-1 min-h-9" onClick={() => setAt(at + 1)}>
                    Следующее дело
                  </Button>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
