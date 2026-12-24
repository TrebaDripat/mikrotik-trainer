import { cx } from '@/shared/cx'
import { lessonHref, lessonInfo, type LessonId } from '@/shared/lessons'
import { useApp } from '@/store'

/** Лампочка урока: горит, когда он пройден. */
export const Led = ({ on, className }: { on: boolean; className?: string }) => (
  <span aria-hidden className={cx('size-2.5 shrink-0 rounded-full ring-1 ring-inset transition-colors duration-300', on ? 'bg-[#2fae62] ring-ok/40' : 'bg-transparent ring-ink-3/60', className)} />
)

/** Уроки этой же ступени. На широком экране стоят сбоку, на узком уходят под урок. */
export function LevelRail({ current }: { current: LessonId }) {
  const done = useApp((state) => state.lessonsDone)
  const { level } = lessonInfo(current)
  return (
    <aside aria-label={`Ступень ${level.number}`} className="min-[1080px]:sticky min-[1080px]:top-6 min-[1080px]:self-start">
      <h2 className="text-[15px] font-semibold">
        {level.number}. {level.title}
      </h2>
      <ol className="mt-2 space-y-0.5">
        {level.lessons.map((lesson) => {
          const id = lesson.id as LessonId
          const here = id === current
          return (
            <li key={id}>
              <a href={lessonHref(id)} aria-current={here ? 'page' : undefined} className={cx('flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[15px] leading-snug transition-colors duration-150', here ? 'bg-tape font-semibold' : 'text-ink-2 hover:bg-ink/8 hover:text-ink')}>
                <Led on={done[id] ?? false} />
                <span>
                  {lesson.title}
                  {done[id] && <span className="sr-only">, пройден</span>}
                </span>
              </a>
            </li>
          )
        })}
      </ol>
      <p className="mt-4 text-[15px] text-ink-2">{level.promise}</p>
    </aside>
  )
}
