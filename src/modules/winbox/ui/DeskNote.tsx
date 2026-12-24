import { questKey, QUESTS } from '@/shared/quests'
import { useApp } from '@/store'
import { beginQuest } from '../coach/state'

/** Бумажка на пустом столе: WinBox и в жизни встречает пустотой, а новичок не должен гадать, с чего начать. */
export function DeskNote() {
  const version = useApp((s) => s.version)
  const completed = useApp((s) => s.completed)
  const busy = useApp((s) => s.activeQuest !== null || s.activeTicket !== null || s.closedTicket !== null)
  const next = QUESTS.find((quest) => !completed[questKey(quest.id, version)])
  if (busy) return null
  return (
    <div className="absolute inset-0 grid place-items-center p-6 font-sans">
      <div className="relative max-w-[400px] rounded-sm bg-paper px-7 pt-8 pb-6 text-[16px] leading-relaxed text-ink shadow-[0_12px_30px_-12px_rgb(0_0_0/0.55)]">
        <span aria-hidden className="absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 -rotate-2 bg-tape/90" />
        <p className="text-xl leading-tight font-semibold">Стол пустой, и это нормально</p>
        <p className="mt-2">Настоящий WinBox встречает так же: всё спрятано в меню слева. Открывай любые окна, сломать здесь нечего.</p>
        {next && (
          <>
            <p className="mt-2">Или начни с задания: покажу, куда нажимать, и объясню зачем.</p>
            <button type="button" onClick={() => beginQuest(next.id, version)} className="mt-4 rounded-lg bg-ink px-4 py-2.5 text-left font-semibold text-white transition-colors duration-150 hover:bg-ink-2">
              Квест {next.number}. {next.title}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
