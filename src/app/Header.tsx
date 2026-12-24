import { useEffect, useRef } from 'react'
import { ArrowLeft } from 'lucide-react'
import { cx } from '@/shared/cx'
import { LESSONS, lessonHref, lessonInfo } from '@/shared/lessons'
import { QUESTS, questKey } from '@/shared/quests'
import { useApp } from '@/store'
import { MODULES, type ModuleId } from './modules'
import { moduleHref } from './navigation'
import { ResetProgress } from './ResetProgress'

/** Счёт пройденного: уроки и квесты в той версии RouterOS, которая выбрана сейчас. */
function Score() {
  const version = useApp((state) => state.version)
  const quests = useApp((state) => QUESTS.filter((quest) => state.completed[questKey(quest.id, version)]).length)
  const lessons = useApp((state) => LESSONS.filter((lesson) => state.lessonsDone[lesson.id]).length)
  return (
    <p className="flex shrink-0 items-center gap-x-4 text-sm text-steel tabular-nums max-[860px]:hidden">
      <span title={`Пройдено уроков: ${lessons} из ${LESSONS.length}`}>
        Уроки {lessons} из {LESSONS.length}
      </span>
      <span title={`Пройдено квестов в RouterOS ${version}: ${quests} из ${QUESTS.length}`} className="max-[1330px]:hidden">
        Квесты {version}: {quests} из {QUESTS.length}
      </span>
    </p>
  )
}

/** Ушёл из урока в тренажёр или на стенд: дорога обратно всегда на виду. */
function BackToLesson() {
  const from = useApp((state) => state.returnTo)
  if (!from) return <Score />
  const { title } = lessonInfo(from)
  return (
    <a href={lessonHref(from)} title={`Вернуться к уроку «${title}»`} className="flex h-9 min-w-0 shrink items-center gap-2 rounded-sm border border-white/35 px-3 text-[15px] font-medium text-white transition-colors duration-150 hover:bg-white/10">
      <ArrowLeft aria-hidden className="size-4 shrink-0" />
      <span className="truncate">
        К уроку<span className="max-[700px]:hidden"> «{title}»</span>
      </span>
    </a>
  )
}

export function Header({ current }: { current: ModuleId }) {
  const activeTab = useRef<HTMLAnchorElement>(null)
  // На узком экране вкладки листаются: открытая не должна прятаться за краем.
  useEffect(() => {
    // Скобки нужны: новые браузеры возвращают отсюда Promise, а React примет его за функцию очистки.
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [current])

  return (
    <header className="flex h-14 items-center gap-4 bg-ink px-4 max-xl:gap-3 max-xl:px-3 max-sm:gap-2 max-sm:pr-2 max-sm:pl-0">
      <p className="shrink-0 text-[17px] font-semibold text-white max-[1500px]:hidden">Сеть на пальцах</p>
      <nav aria-label="Разделы" className="flex min-w-0 flex-1 gap-1 overflow-x-auto p-1 [scrollbar-width:none] max-sm:pl-4">
        {MODULES.map((module) => {
          const active = module.id === current
          return (
            <a
              key={module.id}
              ref={active ? activeTab : undefined}
              href={moduleHref(module.id)}
              aria-label={module.title}
              aria-current={active ? 'page' : undefined}
              className={cx(
                'inline-flex h-9 shrink-0 items-center rounded-sm px-3 text-[15px] font-medium whitespace-nowrap transition-colors duration-150',
                active ? 'bg-tape text-ink' : 'text-steel hover:bg-white/10 hover:text-white',
              )}
            >
              <span className="max-[1180px]:hidden">{module.title}</span>
              <span className="min-[1181px]:hidden">{module.short}</span>
            </a>
          )
        })}
      </nav>
      {current === 'path' ? <Score /> : <BackToLesson />}
      <ResetProgress />
    </header>
  )
}
