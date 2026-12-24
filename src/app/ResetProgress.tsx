import { useId, useRef } from 'react'
import { RotateCcw } from 'lucide-react'
import { resetBenches } from '@/shared/bench/registry'
import { lessonInfo, type LessonId } from '@/shared/lessons'
import { trackInfo, type TrackId } from '@/shared/tracks'
import { Button } from '@/shared/ui'
import { useApp, type AppState } from '@/store'

/**
 * Чистый лист в одном направлении, второе остаётся как было. Выбранная версия RouterOS и место
 * в учебных разделах - не прогресс, они тоже остаются.
 */
export function resetProgress(track: TrackId) {
  const now = useApp.getState()
  const without = <T,>(record: Partial<Record<TrackId, T>>) => ({ ...record, [track]: undefined })
  const course: Partial<AppState> = {
    lessonsDone: Object.fromEntries(Object.entries(now.lessonsDone).filter(([id]) => lessonInfo(id as LessonId)?.track !== track)),
    lastLesson: without(now.lastLesson),
    examBest: without(now.examBest),
    returnTo: null,
  }
  if (track === 'devops') {
    resetBenches()
    useApp.setState({ ...course, worksDone: {}, pendingDevWork: null, pendingCommand: null })
    return
  }
  const { version, packets, subnets, places, worksDone, pendingDevWork, pendingCommand, line, notes } = now
  useApp.setState({ ...useApp.getInitialState(), version, packets, subnets, track, places, worksDone, pendingDevWork, pendingCommand, line, notes, ...course }, true)
}

const GONE: Record<TrackId, string> = {
  net: 'Отметки об уроках, квестах и заявках исчезнут, а роутер в тренажёре снова станет пустым.',
  devops: 'Отметки об уроках и заданиях DevOps исчезнут, а учебный сервер, хранилище Git, кластер и начатая смена дежурства станут как новые.',
}

export function ResetProgress({ track }: { track: TrackId }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const close = () => dialog.current?.close()
  const { name } = trackInfo(track)
  return (
    <>
      <button
        type="button"
        aria-label="Сбросить прогресс"
        title="Сбросить прогресс"
        onClick={() => dialog.current?.showModal()}
        className="grid size-9 shrink-0 place-items-center rounded-lg text-steel transition-colors duration-150 hover:bg-white/10 hover:text-white"
      >
        <RotateCcw aria-hidden className="size-[18px]" />
      </button>
      <dialog ref={dialog} closedby="any" aria-labelledby={title} className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl bg-paper p-6 text-ink shadow-panel backdrop:bg-ink/60">
        <h2 id={title} className="text-xl font-semibold">
          Сбросить прогресс?
        </h2>
        <p className="mt-2 text-[17px] leading-relaxed">
          Направление «{name}». {GONE[track]} Вернуть это нельзя. Второе направление останется как есть.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button onClick={close}>Оставить как есть</Button>
          <Button
            look="primary"
            onClick={() => {
              resetProgress(track)
              close()
            }}
          >
            Сбросить
          </Button>
        </div>
      </dialog>
    </>
  )
}
