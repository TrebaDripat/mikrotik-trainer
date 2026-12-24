import { use, useLayoutEffect, type ReactNode } from 'react'
import { AppWindow, ArrowLeft, ArrowRight, Check, CircleCheck, MessageSquareQuote, OctagonAlert, Pin } from 'lucide-react'
import { cx } from '@/shared/cx'
import { COURSES, lessonHref, lessonInfo, type LessonId } from '@/shared/lessons'
import { readSession, writeSession } from '@/shared/session'
import { trackInfo } from '@/shared/tracks'
import { Button, MenuPath, Rich } from '@/shared/ui'
import { useApp } from '@/store'
import { loadLesson } from '../lessons'
import { isPracticeDone, openPlace, openPractice, practiceButton, practiceTitle } from '../practice'
import type { Lesson, Mistake, Practice, WinboxPlace } from '../types'
import { Blocks, MEASURE } from './Blocks'
import { Commands } from './Commands'
import { LevelRail } from './LevelRail'
import { Quiz } from './Quiz'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-4">
      <h2 className="text-2xl leading-tight font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Places({ places, from }: { places: WinboxPlace[]; from: LessonId }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-paper">
      {places.map((place) => (
        <li key={place.task} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1 basis-80 space-y-1">
            <p className="font-medium">
              <Rich text={place.task} />
            </p>
            {('both' in place.path ? [['v6 и v7', place.path.both]] : [['v6', place.path.v6], ['v7', place.path.v7]]).map(([label, path]) => (
              <p key={label} className="flex gap-2.5 text-[16px]">
                <span className="w-14 shrink-0 text-[15px] text-ink-2">{label}</span>
                {/* Дорога по меню или слова, если такого места в этой версии нет. */}
                <span>{path!.includes(' > ') || !/[а-яё]/i.test(path!) ? <MenuPath path={path!.split(' > ')} /> : <Rich text={path!} />}</span>
              </p>
            ))}
            {place.note && (
              <p className="text-[16px] text-ink-2">
                <Rich text={place.note} />
              </p>
            )}
          </div>
          {place.open && (
            <Button onClick={() => openPlace(place.open!, from)}>
              <AppWindow aria-hidden className="size-4.5" />
              Открыть окно
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}

function Mistakes({ mistakes }: { mistakes: Mistake[] }) {
  return (
    <ul className="space-y-4">
      {mistakes.map((mistake) => (
        <li key={mistake.see} className={cx(MEASURE, 'flex gap-3')}>
          <OctagonAlert aria-hidden className="mt-1 size-5 shrink-0 text-bad" strokeWidth={1.9} />
          <div>
            <p className="font-semibold">
              <Rich text={mistake.see} />
            </p>
            <p>
              <Rich text={mistake.because} />
            </p>
            <p className="text-ink-2">
              <b className="font-semibold text-ink">Что сделать:</b> <Rich text={mistake.fix} />
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function PracticeList({ items, from }: { items: Practice[]; from: LessonId }) {
  const state = useApp()
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-paper">
      {items.map((item) => {
        const title = practiceTitle(item)
        const done = isPracticeDone(item, state)
        return (
          <li key={`${item.to} ${item.id}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1 basis-80">
              {title && (
                <p className="flex items-center gap-2 font-semibold">
                  {done && <Check aria-label="Пройдено" className="size-4.5 shrink-0 text-ok" strokeWidth={2.5} />}
                  {title}
                </p>
              )}
              <p className="text-[16px]">
                <Rich text={item.text} />
              </p>
            </div>
            <Button onClick={() => openPractice(item, from)}>
              {practiceButton(item, done)}
              <ArrowRight aria-hidden className="size-4" />
            </Button>
          </li>
        )
      })}
    </ul>
  )
}

/** Низ урока: пройден он или нет и куда дальше. */
function Finish({ id }: { id: LessonId }) {
  const done = useApp((state) => state.lessonsDone[id] ?? false)
  const passLesson = useApp((state) => state.passLesson)
  const { lessons } = COURSES[lessonInfo(id).track]
  const at = lessons.findIndex((lesson) => lesson.id === id)
  const before = lessons[at - 1]
  const next = lessons[at + 1]
  return (
    <footer className="space-y-4 border-t border-line pt-6">
      <div aria-live="polite">
        {done ? (
          <p className="flex items-center gap-2.5 text-[17px] font-semibold text-ok">
            <CircleCheck aria-hidden className="size-6" />
            Урок пройден
          </p>
        ) : (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px] text-ink-2">
            Ответь верно на все вопросы, и лампочка урока загорится.
            <Button look="ghost" size="sm" className="min-h-9 underline underline-offset-4" onClick={() => passLesson(id)}>
              Я это знаю, отметить пройденным
            </Button>
          </p>
        )}
      </div>
      <nav aria-label="Соседние уроки" className="flex flex-wrap items-stretch justify-between gap-3">
        {before ? (
          <a href={lessonHref(before.id)} className="flex min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-ink-2 transition-colors duration-150 hover:bg-ink/8 hover:text-ink">
            <ArrowLeft aria-hidden className="size-4.5 shrink-0" />
            <span>
              <span className="block text-sm">Назад</span>
              {before.title}
            </span>
          </a>
        ) : (
          <span />
        )}
        {next && (
          <a
            href={lessonHref(next.id)}
            className={cx('flex min-w-0 items-center gap-3 rounded-lg px-4 py-2 text-right transition-colors duration-150', done ? 'bg-ink text-white hover:bg-ink-2' : 'border border-line bg-paper hover:border-ink-3 hover:bg-sunken')}
          >
            <span>
              <span className={cx('block text-sm', done ? 'text-steel' : 'text-ink-2')}>{next.level.id === lessonInfo(id).level.id ? 'Следующий урок' : `Ступень ${next.level.number}. ${next.level.title}`}</span>
              <span className="font-semibold">{next.title}</span>
            </span>
            <ArrowRight aria-hidden className="size-4.5 shrink-0" />
          </a>
        )}
      </nav>
    </footer>
  )
}

function Content({ lesson }: { lesson: Lesson }) {
  const passLesson = useApp((state) => state.passLesson)
  return (
    <div className="space-y-10 text-[17px] leading-relaxed">
      <div className="space-y-4">
        <p className={cx(MEASURE, 'flex gap-3 rounded-xl border border-line bg-paper px-4 py-3.5 sm:px-5')}>
          <MessageSquareQuote aria-hidden className="mt-1 size-5 shrink-0 text-ink-2" strokeWidth={1.75} />
          <span>
            <Rich text={lesson.situation} />
          </span>
        </p>
        <section aria-label="Если коротко" className={cx(MEASURE, 'rounded-xl bg-tape-soft px-5 py-4')}>
          <h2 className="text-[15px] font-semibold">Если коротко</h2>
          <p className="mt-1">
            <Rich text={lesson.short} />
          </p>
        </section>
      </div>
      <Section title="Что это">
        <Blocks blocks={lesson.what} />
      </Section>
      <Section title="Почему так">
        <Blocks blocks={lesson.why} />
      </Section>
      <Section title="Как это работает">
        <Blocks blocks={lesson.how} />
      </Section>
      {lesson.winbox && (
        <Section title="Где это в WinBox">
          <Places places={lesson.winbox} from={lesson.id} />
        </Section>
      )}
      {lesson.commands && (
        <Section title="Команды и файлы">
          <Commands places={lesson.commands} from={lesson.id} />
        </Section>
      )}
      <Section title="На чём спотыкаются">
        <Mistakes mistakes={lesson.mistakes} />
      </Section>
      <Section title="Запомни">
        <ul className={cx(MEASURE, 'space-y-2')}>
          {lesson.remember.map((line) => (
            <li key={line} className="flex gap-3">
              <Pin aria-hidden className="mt-1 size-4.5 shrink-0 text-ink-2" />
              <span>
                <Rich text={line} />
              </span>
            </li>
          ))}
        </ul>
      </Section>
      {lesson.practice.length > 0 && (
        <Section title="Теперь руками">
          <PracticeList items={lesson.practice} from={lesson.id} />
        </Section>
      )}
      <Section title="Проверь себя">
        <Quiz id={lesson.id} questions={lesson.quiz} onPass={() => passLesson(lesson.id)} />
      </Section>
    </div>
  )
}

/** Ушёл посреди урока в тренажёр и вернулся - страница стоит там же. Пройденный урок открывается с начала. */
function useReadingPlace(id: LessonId) {
  useLayoutEffect(() => {
    const page = document.documentElement
    const key = `lesson-scroll:${id}`
    page.scrollTop = useApp.getState().lessonsDone[id] ? 0 : readSession(key, 0)
    const remember = () => writeSession(key, page.scrollTop)
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [id])
}

export function LessonPage({ id }: { id: LessonId }) {
  const place = lessonInfo(id)
  const track = trackInfo(place.track)
  const lesson = use(loadLesson(id))
  useReadingPlace(id)
  return (
    <div className="mx-auto grid max-w-[1240px] gap-x-12 gap-y-8 px-4 pt-5 pb-16 sm:px-6 min-[1080px]:grid-cols-[minmax(0,1fr)_260px]">
      <article className="min-w-0 space-y-8">
        <header>
          <nav aria-label="Где мы" className="flex flex-wrap items-center gap-x-2 text-[15px] text-ink-2">
            <a href={`#/${track.home}`} className="rounded-sm underline underline-offset-4 hover:text-ink">
              {track.path}
            </a>
            <span aria-hidden>/</span>
            <span>
              Ступень {place.level.number}. {place.level.title}
            </span>
          </nav>
          <h1 className="mt-3 text-[34px] leading-[1.12] font-semibold tracking-[-0.01em] max-sm:text-[28px]">{place.title}</h1>
          <p className="mt-2 max-w-[60ch] text-xl leading-snug text-ink-2">{place.question}</p>
          <p className="mt-2 text-[15px] text-ink-2">
            Урок {place.place} из {place.level.lessons.length}, около {place.minutes} минут
          </p>
        </header>
        {lesson ? <Content lesson={lesson} /> : <p className="text-[17px]">Этот урок ещё пишется.</p>}
        <Finish id={id} />
      </article>
      <LevelRail current={id} />
    </div>
  )
}
