import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { cx } from '@/shared/cx'
import type { WbWindow } from '@/store/winbox'
import { clickTarget, focusWindow, moveWindow, toggleMaximized } from '../engine/actions'
import { Glyph } from './icons'
import { FOCUS } from './kit'

export interface Size {
  w: number
  h: number
}

/** Префикс адреса: win:firewall, dlg:nat-rule, wiz:dhcp-setup. */
export const hostOf = (w: Pick<WbWindow, 'kind' | 'defId'>): string => `${{ window: 'win', dialog: 'dlg', wizard: 'wiz' }[w.kind]}:${w.defId}`

const between = (value: number, max: number) => Math.round(Math.max(0, Math.min(value, Math.max(0, max))))
/** Сколько заголовка обязано остаться на виду, чтобы окно всегда можно было вернуть. */
const GRIP = 90

interface WindowFrameProps {
  w: WbWindow
  title: string
  active: boolean
  /** Размер рабочей области; нули - ещё не измерена. */
  desk: Size
  /** Без размера окно растёт по содержимому. */
  size?: Size
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void
  children: ReactNode
}

/** Плавающее окно внутри WinBox: заголовок, перетаскивание, «развернуть» и «закрыть». */
export function WindowFrame({ w, title, active, desk, size, onKeyDown, children }: WindowFrameProps) {
  const box = useRef<HTMLElement>(null)
  const grab = useRef<{ dx: number; dy: number } | null>(null)
  /** Под какой размер рабочей области окно уже поставлено. */
  const placedFor = useRef<Size | null>(null)
  const known = desk.w > 0
  const x = known ? between(w.x, desk.w - GRIP) : w.x
  const y = known ? between(w.y, desk.h - 24) : w.y

  // Новое окно ставим так, чтобы оно было видно целиком: у движка размеров экрана нет.
  // То же самое, когда уменьшили окно браузера. Двигать окно за край мышкой это не мешает.
  useLayoutEffect(() => {
    if (placedFor.current === desk || !known || !box.current) return
    placedFor.current = desk
    if (w.maximized) return
    const { offsetWidth, offsetHeight } = box.current
    const fitY = between(y, desk.h - offsetHeight - 4)
    // Окно выше рабочей области: справа появится полоса прокрутки, она не должна накрыть кнопки.
    const fitX = between(x, desk.w - offsetWidth - (offsetHeight > desk.h ? 20 : 4))
    if (fitX !== w.x || fitY !== w.y) moveWindow(w.key, fitX, fitY)
  }, [known, desk, x, y, w.key, w.x, w.y, w.maximized])

  // Окно открыли из макета - фокус переходит в него, а после закрытия возвращается, откуда пришёл.
  useEffect(() => {
    const own = box.current
    const before = document.activeElement
    if (before === document.body || own?.closest('[data-wb-root]')?.contains(before)) own?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement && before.isConnected && document.activeElement === document.body) before.focus({ preventScroll: true })
    }
  }, [])

  const startMove = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || w.maximized || (event.target as Element).closest('button')) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    grab.current = { dx: event.clientX - x, dy: event.clientY - y }
  }
  const move = (event: PointerEvent<HTMLElement>) => {
    if (!grab.current) return
    const { dx, dy } = grab.current
    moveWindow(w.key, between(event.clientX - dx, known ? desk.w - GRIP : Infinity), between(event.clientY - dy, known ? desk.h - 24 : Infinity))
  }
  const endMove = () => {
    grab.current = null
  }

  // Диалог растёт по содержимому, но шире области не бывает: сжимаются его поля, а кнопки справа остаются на виду.
  const limit = known ? { width: size && Math.min(size.w, desk.w - 8), height: size && Math.min(size.h, desk.h - 8), maxWidth: desk.w - 8 } : { width: size?.w, height: size?.h }
  const control = cx('flex h-[17px] w-[19px] items-center justify-center border border-[#2b2b2b] bg-[#ededed] text-black hover:bg-white active:bg-[#cfcfcf]', FOCUS)
  return (
    // Окно ловит любое нажатие внутри себя, чтобы подняться над остальными.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={box}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      data-wb-window={w.key}
      onPointerDownCapture={() => focusWindow(w.key)}
      onFocusCapture={() => focusWindow(w.key)}
      onKeyDown={onKeyDown}
      style={w.maximized ? { inset: 0, zIndex: w.z } : { left: x, top: y, zIndex: w.z, ...limit }}
      className="absolute flex flex-col border border-black bg-wb-face outline-none focus-visible:shadow-none"
    >
      <header
        onPointerDown={startMove}
        onPointerMove={move}
        onPointerUp={endMove}
        onPointerCancel={endMove}
        onDoubleClick={(event) => !(event.target as Element).closest('button') && toggleMaximized(w.key)}
        className={cx('flex h-[21px] shrink-0 touch-none items-center gap-0.5 pr-[2px] pl-1.5 text-white select-none', active ? 'bg-wb-title' : 'bg-wb-title-off', !w.maximized && 'cursor-default')}
      >
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <button type="button" aria-label={w.maximized ? 'Вернуть размер окна' : 'Развернуть окно'} onClick={() => toggleMaximized(w.key)} className={control}>
          <Glyph name={w.maximized ? 'restore' : 'maximize'} className="size-3" />
        </button>
        <button type="button" data-wb={`${hostOf(w)}/close`} aria-label="Закрыть окно" onClick={() => clickTarget(`${hostOf(w)}/close`)} className={control}>
          <Glyph name="close" className="size-3" />
        </button>
      </header>
      {children}
    </section>
  )
}
