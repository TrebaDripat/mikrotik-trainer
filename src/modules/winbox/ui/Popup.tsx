import { use, useEffect, useLayoutEffect, useRef, useState, type AriaRole, type HTMLAttributes, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '@/shared/cx'
import { PopupLayer } from './context'

interface Place {
  left: number
  minWidth: number
  maxHeight: number
  top?: number
  bottom?: number
}

/** Список встаёт под кнопкой, а если внизу тесно - над ней. Координаты внутри слоя, то есть макета. */
function placeBy(anchor: HTMLElement, layer: HTMLElement, width: number): Place {
  const a = anchor.getBoundingClientRect()
  const l = layer.getBoundingClientRect()
  const below = l.bottom - a.bottom
  const above = a.top - l.top
  const up = below < 150 && above > below
  const left = Math.max(0, Math.min(a.left - l.left, l.width - Math.max(width, a.width) - 2))
  const box = { left, minWidth: a.width, maxHeight: Math.max(60, Math.min(260, (up ? above : below) - 4)) }
  return up ? { ...box, bottom: l.bottom - a.top } : { ...box, top: a.bottom - l.top }
}

/** Escape закрывает только то, что сверху: до окна под списком или сообщением нажатие не доходит. */
export function useEscape(close: () => void) {
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close()
    }
    document.addEventListener('keydown', press, true)
    return () => document.removeEventListener('keydown', press, true)
  }, [close])
}

interface PopupProps extends HTMLAttributes<HTMLDivElement> {
  role: AriaRole
  anchor: HTMLElement
  onClose: () => void
  /**
   * Закрывать только щелчком внутри макета. Нужно спискам, которые помнит хранилище:
   * иначе кнопка «Показать» в панели тренера сама закрывала бы то, что только что открыла.
   */
  insideOnly?: boolean
}

export function Popup({ role, anchor, onClose, insideOnly, className, children, ...rest }: PopupProps) {
  const layer = use(PopupLayer)
  const box = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<Place | null>(null)

  useLayoutEffect(() => {
    if (!layer) return
    const update = () => setPlace(placeBy(anchor, layer, box.current?.offsetWidth ?? 0))
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [anchor, layer])

  useEffect(() => {
    const zone = anchor.closest('[data-control]') ?? anchor
    const away = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || box.current?.contains(event.target) || zone.contains(event.target)) return
      if (insideOnly && !anchor.closest('[data-wb-root]')?.contains(event.target)) return
      onClose()
    }
    // Щелчок по списку не должен уводить фокус с кнопки, которая его открыла.
    const keepFocus = (event: MouseEvent) => event.preventDefault()
    const own = box.current
    own?.addEventListener('mousedown', keepFocus)
    document.addEventListener('pointerdown', away, true)
    return () => {
      own?.removeEventListener('mousedown', keepFocus)
      document.removeEventListener('pointerdown', away, true)
    }
  }, [anchor, insideOnly, onClose])

  useEscape(() => {
    onClose()
    // Фокус мог стоять на пункте списка, который сейчас исчезнет.
    const button = anchor instanceof HTMLButtonElement ? anchor : anchor.querySelector('button')
    button?.focus()
  })

  if (!layer) return null
  return createPortal(
    <div
      ref={box}
      role={role}
      style={place ?? { visibility: 'hidden' }}
      className={cx('pointer-events-auto absolute w-max overflow-y-auto border border-[#4a4a4a] bg-white shadow-[2px_2px_3px_rgb(0_0_0/0.25)]', className)}
      {...rest}
    >
      {children}
    </div>,
    layer,
  )
}

/** Стрелки вверх и вниз ходят по кнопкам одного меню, не перескакивая из подменю в соседнее. */
export function walkButtons(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const buttons = [...(document.activeElement?.parentElement?.children ?? [])].filter((item) => item instanceof HTMLButtonElement)
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
  if (at < 0) return
  event.preventDefault()
  buttons[(at + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
}
