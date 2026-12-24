import { useState } from 'react'
import { useApp } from '@/store'
import { CtxProvider, PopupLayer } from './context'
import { Desk } from './Desk'
import { CommentWindow, MessageBox } from './MessageBox'
import { SideMenu } from './SideMenu'
import { TopBar } from './TopBar'

const TEXT = 'font-wb text-[12px] leading-4 text-black selection:bg-[#0a64c2] selection:text-white'

/** Макет WinBox 3. Рисует хранилище, а поведение живёт в engine/actions. */
export function WinBox() {
  const [layer, setLayer] = useState<HTMLElement | null>(null)
  /** Под сообщением и окошком Comment остальное не нажимается и клавишей Tab не достаётся. */
  const covered = useApp((s) => s.message !== null || s.commentFor !== null)
  return (
    <CtxProvider>
      <PopupLayer value={layer}>
        <div inert={covered} className={`flex h-full flex-col border border-[#6b6b6b] bg-wb-face shadow-panel ${TEXT}`}>
          <TopBar />
          <div className="flex min-h-0 flex-1">
            <div aria-hidden="true" className="flex w-[23px] shrink-0 items-end justify-center bg-linear-to-b from-[#3f3fc2] to-[#000076] pb-3">
              <span className="rotate-180 text-[15px] leading-none font-bold tracking-wide whitespace-nowrap text-white [writing-mode:vertical-rl]">RouterOS WinBox</span>
            </div>
            <SideMenu />
            <Desk />
          </div>
        </div>
        <div ref={setLayer} className={`pointer-events-none absolute inset-0 overflow-hidden ${TEXT}`} />
        <div className={TEXT}>
          <CommentWindow />
          <MessageBox />
        </div>
      </PopupLayer>
    </CtxProvider>
  )
}
