import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, ChevronDown, ClipboardList, MousePointerClick } from 'lucide-react'
import { cx } from '@/shared/cx'
import { COURSES, lessonHref, lessonInfo, type Course, type LessonId, type LevelId } from '@/shared/lessons'
import { plural } from '@/shared/plural'
import { trackInfo, type TrackId } from '@/shared/tracks'
import { useApp } from '@/store'
import { openPractice } from '../practice'
import { Led } from './LevelRail'
import { RackArt } from './RackArt'
import type { LevelWork, PathView } from './view'

type Level = Course['levels'][number]

const Screw = () => <span aria-hidden className="size-2 rounded-full bg-[#0d151a] ring-1 ring-white/20" />
const Ear = () => (
  <span aria-hidden className="flex w-5 shrink-0 flex-col items-center justify-between self-stretch py-2.5 max-sm:w-4">
    <Screw />
    <Screw />
  </span>
)

/** Строка практики в выдвинутом ящике: задание по шагам или поломка. */
function Work({ work }: { work: LevelWork }) {
  const done = useApp(work.done)
  const Icon = work.fix ? ClipboardList : MousePointerClick
  return (
    <button type="button" onClick={() => openPractice(work.practice)} className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left text-[15px] leading-snug transition-colors duration-150 hover:bg-ground">
      {done ? <Check aria-label="Пройдено" className="mt-0.5 size-4 shrink-0 text-ok" strokeWidth={3} /> : <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-2" />}
      <span className="underline decoration-ink-3/50 underline-offset-4">{work.title}</span>
    </button>
  )
}

function Drawer({ level, works }: { level: Level; works: LevelWork[] }) {
  const lessonsDone = useApp((state) => state.lessonsDone)
  return (
    <div className="grid gap-x-8 gap-y-4 rounded-b-md bg-paper p-4 sm:p-5 min-[820px]:grid-cols-[minmax(0,1fr)_250px]">
      <div>
        <p className="max-w-[62ch] text-[17px] leading-snug">{level.promise}</p>
        <ol className="mt-3 divide-y divide-line border-t border-line">
          {level.lessons.map((lesson) => {
            const id = lesson.id as LessonId
            const done = lessonsDone[id] ?? false
            return (
              <li key={id}>
                <a href={lessonHref(id)} className="group grid grid-cols-[auto_1fr_auto] items-start gap-x-3 px-1 py-2.5 transition-colors duration-150 hover:bg-sunken">
                  <Led on={done} className="mt-[7px]" />
                  <span>
                    <span className="font-semibold group-hover:underline group-hover:underline-offset-4">{lesson.title}</span>
                    {done && <span className="sr-only">, пройден</span>}
                    <span className="block text-[15px] leading-snug text-ink-2">{lesson.question}</span>
                  </span>
                  <span className="mt-0.5 text-sm text-ink-2 tabular-nums">{lesson.minutes} мин</span>
                </a>
              </li>
            )
          })}
        </ol>
      </div>
      {works.length > 0 && (
        <div className="min-[820px]:border-l min-[820px]:border-line min-[820px]:pl-6">
          <h3 className="text-[15px] font-semibold">Руками в тренажёре</h3>
          <ul className="mt-1.5 -ml-2">
            {works.map((work) => (
              <li key={work.key}>
                <Work work={work} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Unit({ level, view, open, here, onToggle }: { level: Level; view: PathView; open: boolean; here: boolean; onToggle: () => void }) {
  const done = useApp((state) => state.lessonsDone)
  const passed = level.lessons.filter((lesson) => done[lesson.id as LessonId]).length
  const all = passed === level.lessons.length
  return (
    <li>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-label={`Ступень ${level.number}. ${level.title}, пройдено ${passed} из ${level.lessons.length}`}
          onClick={onToggle}
          className={cx('group flex min-h-[62px] w-full items-center rounded-md text-left text-white transition-colors duration-150', open ? 'rounded-b-none bg-[#2c404c]' : 'bg-[#22323c] hover:bg-[#2c404c]')}
        >
          <Ear />
          <span className="flex min-w-0 flex-1 items-center gap-3 py-2 pr-1">
            <span className="w-6 shrink-0 text-right font-mono text-sm text-steel tabular-nums">{level.number}</span>
            <span className={cx('rounded-sm px-2 py-0.5 text-[17px] leading-snug font-semibold', here ? 'bg-tape text-ink' : all ? 'bg-[#d7efe0] text-ink' : 'bg-[#eef3f5] text-ink')}>{level.title}</span>
          </span>
          <RackArt art={view.art[level.id]} className={cx('mx-4 h-10 w-[200px] shrink-0 transition-opacity duration-200 max-[640px]:hidden', passed > 0 || open || here ? 'opacity-100' : 'opacity-55 group-hover:opacity-100')} />
          <span className="flex w-[88px] shrink-0 flex-col items-end gap-1.5 pr-1 max-sm:w-12">
            <span aria-hidden className="flex gap-1 max-sm:hidden">
              {level.lessons.map((lesson) => (
                <span key={lesson.id} className={cx('size-2 rounded-full', done[lesson.id as LessonId] ? 'bg-[#45c07a] shadow-[0_0_6px_#45c07a]' : 'bg-white/18')} />
              ))}
            </span>
            <span className="text-sm text-steel tabular-nums">
              {passed}
              <span className="max-sm:hidden"> из </span>
              <span className="sm:hidden">/</span>
              {level.lessons.length}
            </span>
          </span>
          <ChevronDown aria-hidden className={cx('mx-1.5 size-4.5 shrink-0 text-steel transition-transform duration-200', open && 'rotate-180')} />
          <Ear />
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={{ duration: 0.22, ease: 'easeOut' }} className="overflow-hidden">
            <Drawer level={level} works={view.works(level.id)} />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}

/** Начало пути: слева зачем и куда дальше, справа шкаф со ступенями. */
export function Rack({ track, view }: { track: TrackId; view: PathView }) {
  const { levels, lessons } = COURSES[track]
  const { home } = trackInfo(track)
  const lessonsDone = useApp((state) => state.lessonsDone)
  const last = useApp((state) => state.lastLesson[track])
  const best = useApp((state) => state.examBest[track])
  const passed = lessons.filter((lesson) => lessonsDone[lesson.id]).length
  // Главная кнопка ведёт по порядку. Урок, куда только заглянули, - отдельной ссылкой, иначе новичок теряет начало пути.
  const next = lessons.find((lesson) => !lessonsDone[lesson.id]) ?? null
  const peeked = last && last !== next?.id && !lessonsDone[last] ? lessonInfo(last) : null
  const here = next?.level.id ?? null
  const [open, setOpen] = useState<LevelId | null>(here)
  const fresh = passed === 0
  const { Hero } = view

  return (
    <div className="mx-auto grid max-w-[1400px] gap-x-10 gap-y-6 px-4 pt-6 pb-16 sm:px-6 min-[1180px]:grid-cols-[350px_minmax(0,1fr)]">
      <div className="grid content-start gap-x-10 gap-y-6 min-[760px]:max-[1179px]:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <h1 className="text-[36px] leading-[1.08] font-semibold tracking-[-0.015em] max-sm:text-[30px]">{view.title}</h1>
          <p className="mt-3 max-w-[54ch] text-[17px] leading-relaxed">{view.intro}</p>
          {next && (
            <a href={lessonHref(next.id)} className="mt-5 inline-flex items-center gap-3 rounded-lg bg-ink py-2.5 pr-4 pl-5 text-white transition-colors duration-150 hover:bg-ink-2">
              <span>
                <span className="block text-sm text-steel">{fresh ? 'Начать с первого урока' : 'Продолжить'}</span>
                <span className="text-[17px] font-semibold">{next.title}</span>
              </span>
              <ArrowRight aria-hidden className="size-5 shrink-0" />
            </a>
          )}
          {peeked && (
            <p className="mt-3 text-[15px]">
              Был открыт урок{' '}
              <a href={lessonHref(peeked.id)} className="font-medium underline underline-offset-4 hover:bg-tape-soft">
                «{peeked.title}»
              </a>
            </p>
          )}
          <p className="mt-4 text-[15px] text-ink-2 tabular-nums">
            {passed === 0 ? `Всего ${lessons.length} ${plural(lessons.length, 'урок', 'урока', 'уроков')}, каждый на 5–10 минут.` : `Пройдено уроков: ${passed} из ${lessons.length}.`}{' '}
            <a href={`#/${home}/exam`} className="font-medium text-ink underline underline-offset-4 hover:bg-tape-soft">
              Проверить себя
            </a>
            {best !== undefined && `, лучший результат ${Math.round(best * 100)} %`}
          </p>
        </div>
        <div>
          <h2 className="text-[17px] font-semibold">Где что</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {view.ways.map((way) => (
              <li key={way.href}>
                <a href={way.href} className="block py-2 text-[15px] leading-snug text-ink-2 transition-colors duration-150 hover:text-ink">
                  <b className="font-semibold text-ink underline decoration-ink-3/50 underline-offset-4">{way.name}</b>: {way.text}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="min-w-0 space-y-6">
        {Hero && <Hero />}
        <section aria-label="Ступени" className="self-start rounded-xl bg-ink p-2.5 shadow-panel sm:p-3">
          <ol className="space-y-1.5">
            {levels.map((level) => (
              <Unit key={level.id} level={level} view={view} open={open === level.id} here={here === level.id} onToggle={() => setOpen(open === level.id ? null : level.id)} />
            ))}
          </ol>
        </section>
      </div>
    </div>
  )
}
