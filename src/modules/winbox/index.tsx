import { useEffect } from 'react'
import { useApp } from '@/store'
import { CoachPanel } from './coach/CoachPanel'
import { Spotlight } from './coach/Spotlight'
import { beginQuest, showOffice, useCoach } from './coach/state'
import { openWindow, switchVersion } from './engine/actions'
import { startTicket } from './tickets/engine'
import { WinBox } from './ui/WinBox'

/** Тренажёр: слева макет WinBox с подсветкой, справа тренер. На узком экране тренер стоит над макетом: задание должно быть видно сразу. */
export default function WinboxModule() {
  const pending = useApp((s) => s.pendingWindow)
  const clearPendingWindow = useApp((s) => s.clearPendingWindow)

  // Шпаргалка попросила открыть окно: до перехода сюда или пока раздел уже открыт.
  useEffect(() => {
    if (!pending) return
    if (pending.version) switchVersion(pending.version)
    showOffice()
    openWindow(pending.windowId, pending.tabId)
    clearPendingWindow()
  }, [pending, clearPendingWindow])

  // Урок попросил начать квест или взять заявку.
  const work = useApp((s) => s.pendingWork)
  useEffect(() => {
    if (!work) return
    const { version, requestWork } = useApp.getState()
    requestWork(null)
    if ('quest' in work) beginQuest(work.quest, version)
    else startTicket(work.ticket)
    useCoach.setState({ office: false })
  }, [work])

  return (
    <div className="grid gap-3 p-3 min-[1100px]:h-[calc(100dvh-var(--app-header))] min-[1100px]:min-h-[624px] min-[1100px]:grid-cols-[minmax(0,1fr)_320px] min-[1340px]:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-h-0 min-w-0">
        <p className="mb-2 text-[15px] text-ink-2 min-[944px]:hidden">Удобнее с компьютера: окна WinBox рассчитаны на большой экран. Здесь макет можно двигать пальцем вбок.</p>
        <div className="h-[max(600px,calc(100dvh-var(--app-header)-396px))] overflow-x-auto overflow-y-hidden min-[1100px]:h-full">
          <div data-wb-root className="relative h-full min-w-[920px] min-[1100px]:min-w-[740px]">
            <WinBox />
            <Spotlight />
          </div>
        </div>
      </div>
      {/* Панель прокручивается сама. relative и overflow: иначе подписи для чтения с экрана вылезают из колонки и растягивают страницу. */}
      <aside aria-label="Тренер" className="relative min-w-0 max-[1099px]:order-first min-[1100px]:min-h-0 min-[1100px]:overflow-hidden">
        <CoachPanel />
      </aside>
    </div>
  )
}
