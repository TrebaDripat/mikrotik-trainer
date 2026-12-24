import { use, useMemo } from 'react'
import { ArrowRight, RotateCcw } from 'lucide-react'
import { lessonHref, lessonInfo } from '@/shared/lessons'
import { useSessionState } from '@/shared/session'
import { trackInfo, type TrackId } from '@/shared/tracks'
import { Button, Rich } from '@/shared/ui'
import { useApp } from '@/store'
import { PASS_SHARE, pickExam, type ExamQuestion } from '../exam'
import { loadAllLessons } from '../lessons'
import type { Lesson } from '../types'
import { QuestionView } from './Quiz'

const share = (value: number) => `${Math.round(value * 100)} %`

const JOB: Record<TrackId, string> = { net: 'младшего администратора', devops: 'младшего DevOps' }

/** Итог: сколько верно с первого раза и какие уроки повторить. */
function Result({ track, exam, answers, onAgain }: { track: TrackId; exam: ExamQuestion[]; answers: number[]; onAgain: () => void }) {
  const missed = exam.filter((item, index) => answers[index] !== item.question.right)
  const right = exam.length - missed.length
  const passed = right / exam.length >= PASS_SHARE
  return (
    <section aria-label="Итог" className="space-y-6">
      <div>
        <p className="text-[17px] text-ink-2">С первого раза верно</p>
        <p className="text-5xl font-semibold tabular-nums">
          {right} из {exam.length}
        </p>
        <p className="mt-3 max-w-[60ch] text-[17px] leading-relaxed">
          {passed ? `Уверенно. С таким багажом уже можно идти на собеседование ${JOB[track]}.` : `До уверенного результата не хватает: нужно хотя бы ${share(PASS_SHARE)}. Ниже темы, которые стоит перечитать.`}
        </p>
      </div>
      {missed.length > 0 && (
        <div>
          <h2 className="text-2xl font-semibold">Повторить</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {missed.map(({ lesson, question }) => (
              <li key={question.ask} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[1fr_auto] sm:items-baseline">
                <div className="text-[16px]">
                  <p className="font-medium">
                    <Rich text={question.ask} />
                  </p>
                  <p className="text-ink-2">
                    <Rich text={`${question.options[question.right]!.text}. ${question.options[question.right]!.why}`} />
                  </p>
                </div>
                <a href={lessonHref(lesson)} className="inline-flex items-center gap-1.5 text-[15px] font-medium underline underline-offset-4 hover:bg-tape-soft">
                  {lessonInfo(lesson).title}
                  <ArrowRight aria-hidden className="size-4" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button look="primary" onClick={onAgain}>
        <RotateCcw aria-hidden className="size-4" />
        Другие вопросы
      </Button>
    </section>
  )
}

function Exam({ track, lessons }: { track: TrackId; lessons: Lesson[] }) {
  const saveExam = useApp((state) => state.saveExam)
  /** chosen - все нажатые варианты по каждому вопросу; в счёт идёт только первый. Переживает «Назад» и обновление страницы. */
  const [{ seed, chosen, at }, setState] = useSessionState<{ seed: number; chosen: number[][]; at: number }>(track === 'net' ? 'exam' : `exam-${track}`, () => ({ seed: Math.floor(Math.random() * 1e9), chosen: [], at: 0 }))
  const exam = useMemo(() => pickExam(lessons, seed), [lessons, seed])
  const current = exam[at]
  const again = () => setState({ seed: seed + 1, chosen: [], at: 0 })
  if (!current) return <Result track={track} exam={exam} answers={chosen.map((options) => options[0]!)} onAgain={again} />

  const now = chosen[at] ?? []
  const solved = now.includes(current.question.right)
  const next = () => {
    if (at === exam.length - 1) saveExam(track, exam.filter((item, index) => chosen[index]?.[0] === item.question.right).length / exam.length)
    setState({ seed, chosen, at: at + 1 })
  }
  return (
    <div className="space-y-6">
      <p className="flex flex-wrap items-center gap-x-4 text-[15px] text-ink-2 tabular-nums">
        Вопрос {at + 1} из {exam.length}
        {at > 0 && (
          <Button look="ghost" size="sm" onClick={again}>
            Начать заново
          </Button>
        )}
      </p>
      <QuestionView
        key={current.question.ask}
        question={current.question}
        number={at + 1}
        chosen={now}
        onChoose={(option) => setState({ seed, at, chosen: Object.assign([...chosen], { [at]: [...now, option] }) })}
      />
      <Button look="primary" disabled={!solved} onClick={next}>
        {at === exam.length - 1 ? 'Показать итог' : 'Дальше'}
        <ArrowRight aria-hidden className="size-4" />
      </Button>
    </div>
  )
}

/** Общая проверка: двадцать случайных вопросов из всех уроков. */
export function ExamPage({ track }: { track: TrackId }) {
  const lessons = use(loadAllLessons(track))
  const { home, path } = trackInfo(track)
  return (
    <div className="mx-auto max-w-[820px] space-y-8 px-4 pt-6 pb-16 sm:px-6">
      <header>
        <a href={`#/${home}`} className="text-[15px] text-ink-2 underline underline-offset-4 hover:text-ink">
          {path}
        </a>
        <h1 className="mt-3 text-[34px] leading-tight font-semibold">Проверка знаний</h1>
        <p className="mt-2 max-w-[62ch] text-[17px] leading-relaxed text-ink-2">Двадцать случайных вопросов со всех ступеней. В счёт идёт первый ответ, но вопрос не отпустит, пока не найдёшь верный: так запоминается лучше.</p>
      </header>
      {lessons.length === 0 ? <p>Вопросов пока нет.</p> : <Exam track={track} lessons={lessons} />}
    </div>
  )
}
