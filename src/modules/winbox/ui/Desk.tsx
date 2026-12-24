import { memo, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { cx } from '@/shared/cx'
import { useApp } from '@/store'
import type { WbWindow } from '@/store/winbox'
import { clickTarget } from '../engine/actions'
import { dialogDef, windowDef, wizardDef } from '../engine/lookup'
import type { Ctx } from '../engine/types'
import { useCtx } from './context'
import { DeskNote } from './DeskNote'
import { DialogWindow } from './DialogWindow'
import { ListWindow } from './ListWindow'
import { ToolWindow } from './ToolWindow'
import { hostOf, WindowFrame, type Size } from './WindowFrame'
import { WizardWindow } from './WizardWindow'

/** Серая рабочая область с окнами. */
export function Desk() {
  const windows = useApp((s) => s.windows)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size>({ w: 0, h: 0 })

  // Меряем вместе с полосами прокрутки: иначе их появление меняло бы размер окон, а те - снова полосы.
  useLayoutEffect(() => {
    const desk = box.current
    if (!desk) return
    const measure = () => setSize((old) => (old.w === desk.offsetWidth && old.h === desk.offsetHeight ? old : { w: desk.offsetWidth, h: desk.offsetHeight }))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(desk)
    return () => observer.disconnect()
  }, [])

  const top = Math.max(0, ...windows.map((w) => w.z))
  // Развёрнутое окно спереди занимает всю область: прокручивать за ним нечего.
  const filled = windows.some((w) => w.maximized && w.z === top)
  useLayoutEffect(() => {
    if (!filled || !box.current) return
    box.current.scrollLeft = 0
    box.current.scrollTop = 0
  }, [filled])

  // Порядок в DOM не зависит от того, какое окно сверху: иначе при щелчке окна терялись бы прокрутка и фокус.
  const stable = windows.toSorted((a, b) => a.key.localeCompare(b.key))
  return (
    <div ref={box} className={cx('relative isolate min-w-0 flex-1 bg-wb-desk', filled ? 'overflow-hidden' : 'overflow-auto')}>
      {windows.length === 0 && <DeskNote />}
      {stable.map((w) => (
        <DeskWindow key={w.key} w={w} active={w.z === top} desk={size} />
      ))}
    </div>
  )
}

function titleOf(w: WbWindow, ctx: Ctx): string {
  if (w.kind === 'wizard') return wizardDef(w.defId).title
  if (w.kind === 'dialog') return dialogDef(w.defId).title(w.draft, ctx, w.itemId)
  const { title } = windowDef(w.defId)
  return typeof title === 'function' ? title(ctx) : title
}

const DeskWindow = memo(function DeskWindow({ w, active, desk }: { w: WbWindow; active: boolean; desk: Size }) {
  const ctx = useCtx()
  const frame = { w, active, desk, title: titleOf(w, ctx) }
  const tool = w.kind === 'window' ? windowDef(w.defId).tool : undefined
  if (tool) {
    // Enter в поле - то же, что Start.
    const onEnter = (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) clickTarget(`${hostOf(w)}/btn:start`)
    }
    return (
      <WindowFrame {...frame} size={windowDef(w.defId).size} onKeyDown={onEnter}>
        <ToolWindow defId={w.defId} tool={tool} draft={w.draft} selected={w.selected} />
      </WindowFrame>
    )
  }
  if (w.kind === 'window') {
    return (
      <WindowFrame {...frame} size={windowDef(w.defId).size}>
        <ListWindow defId={w.defId} tabId={w.tab} selected={w.selected} />
      </WindowFrame>
    )
  }

  const host = hostOf(w)
  const locked = w.kind === 'dialog' && w.itemId !== null && (dialogDef(w.defId).locked?.(w.itemId, ctx) ?? false)
  const done = w.kind === 'wizard' && w.tab === 'done'
  // Как в Windows: Enter нажимает кнопку с тёмной рамкой, Escape закрывает окно.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') clickTarget(`${host}/btn:${locked || done ? 'ok' : 'cancel'}`)
    else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) clickTarget(`${host}/btn:${w.kind === 'dialog' || done ? 'ok' : 'next'}`)
  }
  return (
    <WindowFrame {...frame} onKeyDown={onKeyDown}>
      {w.kind === 'dialog' ? <DialogWindow defId={w.defId} tabId={w.tab} itemId={w.itemId} draft={w.draft} /> : <WizardWindow defId={w.defId} pageId={w.tab} draft={w.draft} />}
    </WindowFrame>
  )
})
