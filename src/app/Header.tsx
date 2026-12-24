import { useEffect, useRef } from 'react'
import { ArrowLeft, Infinity as InfinityIcon, Network, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { WORKS } from '@/shared/devops/works'
import { COURSES, lessonHref, lessonInfo } from '@/shared/lessons'
import { QUESTS, questKey } from '@/shared/quests'
import { trackInfo, TRACKS, type TrackId } from '@/shared/tracks'
import { useApp } from '@/store'
import { MODULES, type ModuleInfo } from './modules'
import { moduleHref, trackHref } from './navigation'
import { ResetProgress } from './ResetProgress'

const TRACK_ICON: Record<TrackId, LucideIcon> = { net: Network, devops: InfinityIcon }

/** Счёт пройденного в открытом направлении: уроки и то, что сделано руками. */
function Score({ track }: { track: TrackId }) {
  const version = useApp((state) => state.version)
  const { lessons } = COURSES[track]
  const passed = useApp((state) => lessons.filter((lesson) => state.lessonsDone[lesson.id]).length)
  const quests = useApp((state) => QUESTS.filter((quest) => state.completed[questKey(quest.id, version)]).length)
  const works = useApp((state) => WORKS.filter((work) => state.worksDone[work.id]).length)
  return (
    <p className="flex shrink-0 items-center gap-x-4 text-sm text-steel tabular-nums max-[620px]:hidden">
      <span title={`Пройдено уроков: ${passed} из ${lessons.length}`}>
        Уроки {passed} из {lessons.length}
      </span>
      {track === 'net' ? (
        <span title={`Пройдено квестов в RouterOS ${version}: ${quests} из ${QUESTS.length}`} className="max-[760px]:hidden">
          Квесты {version}: {quests} из {QUESTS.length}
        </span>
      ) : (
        <span title={`Сделано заданий: ${works} из ${WORKS.length}`} className="max-[760px]:hidden">
          Задания {works} из {WORKS.length}
        </span>
      )}
    </p>
  )
}

/** Ушёл из урока в тренажёр или на стенд: дорога обратно всегда на виду. */
function BackToLesson({ track }: { track: TrackId }) {
  const from = useApp((state) => state.returnTo)
  if (!from) return <Score track={track} />
  const { title } = lessonInfo(from)
  return (
    <a href={lessonHref(from)} title={`Вернуться к уроку «${title}»`} className="flex h-8 min-w-0 shrink items-center gap-2 rounded-sm border border-white/35 px-3 text-[15px] font-medium text-white transition-colors duration-150 hover:bg-white/10">
      <ArrowLeft aria-hidden className="size-4 shrink-0" />
      <span className="truncate">
        К уроку<span className="max-[700px]:hidden"> «{title}»</span>
      </span>
    </a>
  )
}

/** Переключатель направлений: две закладки, открытая переходит в ряд своих разделов. */
function TrackSwitch({ current }: { current: TrackId }) {
  const places = useApp((state) => state.places)
  return (
    <nav aria-label="Направление" className="flex shrink-0 self-end">
      {TRACKS.map(({ id, name }) => {
        const active = id === current
        const Icon = TRACK_ICON[id]
        return (
          <a
            key={id}
            href={active ? moduleHref(trackInfo(id).home) : trackHref(id, places)}
            aria-current={active ? 'true' : undefined}
            className={cx(
              'inline-flex h-10 items-center gap-2 rounded-t-lg px-4 text-[16px] font-semibold whitespace-nowrap transition-colors duration-150 max-sm:px-3',
              active ? 'bg-ink text-white' : 'text-steel hover:bg-white/8 hover:text-white',
            )}
          >
            <Icon aria-hidden className="size-4.5" strokeWidth={2.2} />
            {name}
          </a>
        )
      })}
    </nav>
  )
}

/** Шапка в два ряда: сверху направление и счёт, под ним разделы этого направления. Высота обязана совпадать с --app-header. */
export function Header({ current }: { current: ModuleInfo }) {
  const { track } = current
  const activeTab = useRef<HTMLAnchorElement>(null)
  // На узком экране вкладки листаются: открытая не должна прятаться за краем.
  useEffect(() => {
    // Скобки нужны: новые браузеры возвращают отсюда Promise, а React примет его за функцию очистки.
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [current.id])

  return (
    <header className="bg-[#0c1419]">
      <div className="flex h-11 items-center gap-3 px-4 max-xl:px-3 max-sm:gap-2 max-sm:pr-2">
        <TrackSwitch current={track} />
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          {current.id === trackInfo(track).home ? <Score track={track} /> : <BackToLesson track={track} />}
          <ResetProgress track={track} />
        </div>
      </div>
      <nav aria-label="Разделы" className="flex h-12 items-center gap-1 overflow-x-auto bg-ink px-4 [scrollbar-width:none] max-xl:px-3">
        {MODULES.filter((module) => module.track === track).map((module) => {
          const active = module.id === current.id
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
    </header>
  )
}
