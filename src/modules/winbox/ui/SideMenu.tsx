import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { cx } from '@/shared/cx'
import { useApp } from '@/store'
import { MENU, WINDOWS } from '../config/registry'
import { clickTarget } from '../engine/actions'
import type { MenuItem } from '../engine/types'
import { Glyph, Icon } from './icons'
import { DiffMark, FOCUS, tells } from './kit'
import { walkButtons } from './Popup'

const ROW = 'flex h-5 w-full items-center gap-1.5 text-left whitespace-nowrap'

/** Что сказать про пункт: у окна это его описание, у пункта без окна - заглушка. */
const hintOf = ({ stub, opens }: MenuItem) => stub ?? (opens && 'window' in opens ? WINDOWS.find((def) => def.id === opens.window)?.about : undefined)

export function SideMenu() {
  const version = useApp((s) => s.version)
  const openId = useApp((s) => s.openMenu)
  const setOpenMenu = useApp((s) => s.setOpenMenu)
  const nav = useRef<HTMLDivElement>(null)
  /** Меню открыли клавиатурой: фокус должен перейти внутрь подменю. */
  const [byKeyboard, setByKeyboard] = useState(false)
  const items = MENU[version]
  const open = items.find((item) => item.id === openId && item.children)

  // Щелчок мимо меню закрывает подменю. Только внутри макета: панель тренера живёт снаружи и нажимает «за ученика».
  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => {
      const root = nav.current?.closest('[data-wb-root]')
      if (event.target instanceof Node && root?.contains(event.target) && !nav.current?.contains(event.target)) setOpenMenu(null)
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [open, setOpenMenu])

  return (
    <div
      ref={nav}
      role="menu"
      tabIndex={-1}
      aria-label="Меню WinBox"
      className="relative z-10 shrink-0 border-r border-[#8c8c8c] outline-none focus-visible:shadow-none"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return walkButtons(event)
        setOpenMenu(null)
        nav.current?.querySelector<HTMLElement>(`[data-wb="menu:${open.id}"]`)?.focus()
      }}
    >
      <div className="h-full w-[138px] overflow-x-hidden overflow-y-auto py-0.5">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            data-wb={`menu:${item.id}`}
            aria-haspopup={item.children ? 'menu' : undefined}
            aria-expanded={item.children ? item === open : undefined}
            onClick={(event) => {
              setByKeyboard(event.detail === 0)
              clickTarget(`menu:${item.id}`)
            }}
            className={cx(ROW, 'pr-1 pl-1.5', item === open ? 'bg-wb-select' : 'hover:bg-[#d7e6f5]', FOCUS)}
            {...tells({ kind: 'menu', label: item.label, hint: hintOf(item), diff: item.diff })}
          >
            {item.icon ? <Icon name={item.icon} /> : <span className="size-4 shrink-0" />}
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.diff && <DiffMark />}
            {item.children && <Glyph name="right" className="size-3" />}
          </button>
        ))}
      </div>
      {open && <FlyOut key={open.id} parent={open} byKeyboard={byKeyboard} />}
    </div>
  )
}

/** Подменю справа от пункта. Длинное (IP) сдвигается вверх, чтобы поместиться целиком. */
function FlyOut({ parent, byKeyboard }: { parent: MenuItem; byKeyboard: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)

  useLayoutEffect(() => {
    const nav = box.current?.parentElement
    const item = nav?.querySelector(`[data-wb="menu:${parent.id}"]`)
    if (!nav || !item || !box.current) return
    const wanted = item.getBoundingClientRect().top - nav.getBoundingClientRect().top - 1
    setTop(Math.max(0, Math.min(wanted, nav.clientHeight - box.current.offsetHeight)))
  }, [parent.id])

  useEffect(() => {
    if (byKeyboard) box.current?.querySelector('button')?.focus()
  }, [byKeyboard])

  return (
    <div ref={box} role="menu" aria-label={parent.label} style={{ top }} className="absolute left-full max-h-full overflow-y-auto border border-[#6b6b6b] bg-wb-face py-0.5 shadow-[2px_2px_4px_rgb(0_0_0/0.3)]">
      {parent.children?.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          data-wb={`menu:${parent.id}.${item.id}`}
          onClick={() => clickTarget(`menu:${parent.id}.${item.id}`)}
          className={cx(ROW, 'pr-3 pl-3 hover:bg-wb-select', FOCUS)}
          {...tells({ kind: 'menu', label: `${parent.label} > ${item.label}`, hint: hintOf(item), diff: item.diff })}
        >
          <span className="flex-1">{item.label}</span>
          {item.diff && <DiffMark />}
        </button>
      ))}
    </div>
  )
}
