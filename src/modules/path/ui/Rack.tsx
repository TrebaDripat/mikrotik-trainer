import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Check, ChevronDown, ClipboardList, MousePointerClick } from 'lucide-react'
import { cx } from '@/shared/cx'
import { LESSONS, LEVELS, lessonHref, lessonInfo, type LessonId, type LevelId } from '@/shared/lessons'
import { plural } from '@/shared/plural'
import { questInfo, questKey, type QuestId } from '@/shared/quests'
import { TICKETS } from '@/shared/tickets'
import { useApp } from '@/store'
import { openPractice } from '../practice'
import { Led } from './LevelRail'
import { RackArt } from './RackArt'

type Level = (typeof LEVELS)[number]

/** Какие квесты тренажёра продолжают ступень. */
const QUESTS_OF: Partial<Record<LevelId, QuestId[]>> = {
  start: ['base'],
  address: ['dhcp'],
  shield: ['nat', 'forward', 'secure'],
  wifi: ['wifi'],
  vlan: ['vlan'],
  vpn: ['vpn'],
  care: ['queue', 'care'],
}

/** Чем занимаются в каждом разделе приложения. Порядок тот же, в каком их проходят. */
const WAYS: { href: string; name: string; text: string }[] = [
  { href: '#/packets', name: 'Теория пакетов', text: 'посмотреть, что летит по проводу' },
  { href: '#/subnets', name: 'Стенд', text: 'подвигать маску, перекрасить порты, сломать и починить' },
  { href: '#/winbox', name: 'Тренажёр WinBox', text: 'настроить роутер мышкой и закрыть заявки' },
  { href: '#/cheatsheet', name: 'Шпаргалка', text: 'словарь, порты и порядок действий под рукой' },
]

const Screw = () => <span aria-hidden className="size-2 rounded-full bg-[#0d151a] ring-1 ring-white/20" />
const Ear = () => (
  <span aria-hidden className="flex w-5 shrink-0 flex-col items-center justify-between self-stretch py-2.5 max-sm:w-4">
    <Screw />
    <Screw />
  </span>
)

/** Строка практики в выдвинутом ящике: квест или заявка. */
function Work({ done, icon: Icon, onClick, children }: { done: boolean; icon: typeof Check; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left text-[15px] leading-snug transition-colors duration-150 hover:bg-ground">
      {done ? <Check aria-label="Пройдено" className="mt-0.5 size-4 shrink-0 text-ok" strokeWidth={3} /> : <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-2" />}
      <span className="underline decoration-ink-3/50 underline-offset-4">{children}</span>
    </button>
  )
}

function Drawer({ level }: { level: Level }) {
  const lessonsDone = useApp((state) => state.lessonsDone)
  const completed = useApp((state) => state.completed)
  const solved = useApp((state) => state.solvedTickets)
  const quests = QUESTS_OF[level.id] ?? []
  const tickets = TICKETS.filter((ticket) => ticket.level === level.id)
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
      {quests.length + tickets.length > 0 && (
        <div className="min-[820px]:border-l min-[820px]:border-line min-[820px]:pl-6">
          <h3 className="text-[15px] font-semibold">Руками в тренажёре</h3>
          <ul className="mt-1.5 -ml-2">
            {quests.map((id) => (
              <li key={id}>
                <Work done={Boolean(completed[questKey(id, 'v6')] ?? completed[questKey(id, 'v7')])} icon={MousePointerClick} onClick={() => openPractice({ to: 'quest', id, text: '' })}>
                  Квест {questInfo(id).number}. {questInfo(id).title}
                </Work>
              </li>
            ))}
            {tickets.map((ticket) => (
              <li key={ticket.id}>
                <Work done={solved[ticket.id] ?? false} icon={ClipboardList} onClick={() => openPractice({ to: 'ticket', id: ticket.id, text: '' })}>
                  Заявка: {ticket.title}
                </Work>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Unit({ level, open, here, onToggle }: { level: Level; open: boolean; here: boolean; onToggle: () => void }) {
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
          <RackArt level={level.id} className={cx('mx-4 h-10 w-[200px] shrink-0 transition-opacity duration-200 max-[640px]:hidden', passed > 0 || open || here ? 'opacity-100' : 'opacity-55 group-hover:opacity-100')} />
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
            <Drawer level={level} />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}

/** Начало «Пути админа»: слева зачем и куда дальше, справа шкаф со ступенями. */
export function Rack() {
  const lessonsDone = useApp((state) => state.lessonsDone)
  const last = useApp((state) => state.lastLesson)
  const best = useApp((state) => state.examBest)
  const passed = LESSONS.filter((lesson) => lessonsDone[lesson.id]).length
  // Главная кнопка ведёт по порядку. Урок, куда только заглянули, - отдельной ссылкой, иначе новичок теряет начало пути.
  const next = LESSONS.find((lesson) => !lessonsDone[lesson.id]) ?? null
  const peeked = last && last !== next?.id && !lessonsDone[last] ? lessonInfo(last) : null
  const here = next?.level.id ?? null
  const [open, setOpen] = useState<LevelId | null>(here)
  const fresh = passed === 0

  return (
    <div className="mx-auto grid max-w-[1400px] gap-x-10 gap-y-6 px-4 pt-6 pb-16 sm:px-6 min-[1180px]:grid-cols-[350px_minmax(0,1fr)]">
      <div className="grid content-start gap-x-10 gap-y-6 min-[760px]:max-[1179px]:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <h1 className="text-[36px] leading-[1.08] font-semibold tracking-[-0.015em] max-sm:text-[30px]">С нуля до администратора сетей</h1>
          <p className="mt-3 max-w-[54ch] text-[17px] leading-relaxed">
            Двенадцать ступеней: от «что такое сеть» до первого рабочего дня. В каждом уроке сначала беда из жизни, потом что это, почему так устроено и где искать в WinBox. Дальше то же самое руками.
          </p>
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
            {passed === 0 ? `Всего ${LESSONS.length} ${plural(LESSONS.length, 'урок', 'урока', 'уроков')}, каждый на 5–10 минут.` : `Пройдено уроков: ${passed} из ${LESSONS.length}.`}{' '}
            <a href="#/path/exam" className="font-medium text-ink underline underline-offset-4 hover:bg-tape-soft">
              Проверить себя
            </a>
            {best !== null && `, лучший результат ${Math.round(best * 100)} %`}
          </p>
        </div>
        <div>
          <h2 className="text-[17px] font-semibold">Где что</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {WAYS.map((way) => (
              <li key={way.href}>
                <a href={way.href} className="block py-2 text-[15px] leading-snug text-ink-2 transition-colors duration-150 hover:text-ink">
                  <b className="font-semibold text-ink underline decoration-ink-3/50 underline-offset-4">{way.name}</b>: {way.text}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <section aria-label="Ступени" className="self-start rounded-xl bg-ink p-2.5 shadow-panel sm:p-3">
        <ol className="space-y-1.5">
          {LEVELS.map((level) => (
            <Unit key={level.id} level={level} open={open === level.id} here={here === level.id} onToggle={() => setOpen(open === level.id ? null : level.id)} />
          ))}
        </ol>
      </section>
    </div>
  )
}
