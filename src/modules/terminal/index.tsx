import { useEffect } from 'react'
import { BenchLayout, TerminalView, WorkPanel } from '@/shared/bench'
import { useApp } from '@/store'
import { useTerminal } from './bench'
import { ServerPicture } from './ServerPicture'

/** «Сервер и терминал»: сверху живая картинка сервера, под ней терминал, рядом задание. */
export default function TerminalModule() {
  // Урок попросил показать команду: вставляем её в строку, запускает ученик.
  const command = useApp((s) => s.pendingCommand)
  useEffect(() => {
    if (command === null) return
    useApp.getState().requestCommand(null)
    useTerminal.getState().setDraft(command)
  }, [command])

  return (
    <>
      <h1 className="sr-only">Сервер и терминал</h1>
      {/* relative держит внутри терминала скрытую подпись строки ввода: без него длинный ответ растягивает страницу вниз. */}
      <BenchLayout panel={<WorkPanel useBench={useTerminal} />} picture={<ServerPicture />} terminal={<TerminalView useBench={useTerminal} title="deploy@shop-1, вход по SSH" className="relative" />} />
    </>
  )
}
