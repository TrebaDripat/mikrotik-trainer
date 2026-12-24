import { useMemo } from 'react'
import { Check, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { useSessionState } from '@/shared/session'
import { Rich } from '@/shared/ui'
import { shuffled } from '../shuffle'
import type { Question } from '../types'

/** Один вопрос. Ошибиться можно сколько угодно: пояснение есть у каждого варианта, верный ответ закрывает вопрос. */
export function QuestionView({ question, number, chosen, onChoose }: { question: Question; number: number; chosen: readonly number[]; onChoose: (option: number) => void }) {
  const order = useMemo(() => shuffled(question.options.length, question.ask), [question])
  const solved = chosen.includes(question.right)
  const last = chosen.at(-1)
  return (
    <fieldset className="min-w-0">
      <legend className="text-[17px] font-semibold">
        {number}. <Rich text={question.ask} />
      </legend>
      <ul className="mt-2.5 space-y-1.5">
        {order.map((option) => {
          const tried = chosen.includes(option)
          const ok = option === question.right
          const Icon = ok ? Check : X
          return (
            <li key={option}>
              <button
                type="button"
                aria-pressed={tried}
                disabled={solved && !ok}
                onClick={() => !solved && onChoose(option)}
                className={cx(
                  'flex w-full items-start gap-3 rounded-lg border px-3.5 py-2.5 text-left text-[16px] transition-colors duration-150',
                  !tried && 'border-line bg-paper enabled:hover:border-ink-3 enabled:hover:bg-sunken disabled:cursor-default disabled:text-ink-3',
                  tried && (ok ? 'border-ok bg-ok-soft' : 'border-bad/50 bg-bad-soft disabled:cursor-default'),
                )}
              >
                <span aria-hidden className={cx('mt-1 grid size-4.5 shrink-0 place-items-center rounded-full border', !tried ? 'border-ink-3' : ok ? 'border-ok bg-ok text-white' : 'border-bad bg-bad text-white')}>
                  {tried && <Icon className="size-3" strokeWidth={3.5} />}
                </span>
                <span className="min-w-0">
                  <Rich text={question.options[option]!.text} />
                  {tried && (option === last || ok) && (
                    <span className="mt-1 block text-[15px] text-ink-2">
                      <b className={cx('font-semibold', ok ? 'text-ok' : 'text-bad')}>{ok ? 'Верно.' : 'Не то.'}</b> <Rich text={question.options[option]!.why} />
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}

/** «Проверь себя»: когда на все вопросы ответили верно, урок пройден. */
export function Quiz({ id, questions, onPass }: { id: string; questions: Question[]; onPass: () => void }) {
  const [answers, setAnswers] = useSessionState<readonly (readonly number[])[]>(`lesson-quiz:${id}:${questions.length}`, () => questions.map(() => []))
  const solved = questions.filter((question, index) => answers[index]!.includes(question.right)).length

  const choose = (index: number, option: number) => {
    const next = answers.map((chosen, at) => (at === index && !chosen.includes(option) ? [...chosen, option] : chosen))
    setAnswers(next)
    if (questions.every((question, at) => next[at]!.includes(question.right))) onPass()
  }

  return (
    <div className="space-y-7">
      {questions.map((question, index) => (
        <QuestionView key={question.ask} question={question} number={index + 1} chosen={answers[index]!} onChoose={(option) => choose(index, option)} />
      ))}
      <p role="status" className="text-[15px] text-ink-2 tabular-nums">
        Верно: {solved} из {questions.length}
      </p>
    </div>
  )
}
