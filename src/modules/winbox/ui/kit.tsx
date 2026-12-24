import type { ReactNode } from 'react'
import { cx } from '@/shared/cx'
import { useApp } from '@/store'
import { useWbFocus, type FocusInfo } from '../coach/focus'
import { clickTarget } from '../engine/actions'
import { Glyph, type GlyphName } from './icons'

/** Фокус внутри макета синий, как в Windows: жёлтая лента приложения здесь значила бы «нажми сюда». */
export const FOCUS = 'focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-[#0a5fb4] focus-visible:shadow-none'
/** Белое утопленное поле Win32: сверху и слева темнее. */
export const SUNKEN = 'border border-[#8a8a8a] border-r-[#cfcfcf] border-b-[#cfcfcf] bg-white'
/** Закрытое поле: цвета окна, рамка едва видна. */
export const CLOSED = 'border border-[#c2c2c2] bg-[#e6e6e6]'
const RAISED = 'border border-[#9a9a9a] bg-[#ebebeb]'
const LIVE = 'hover:border-[#3c7fb1] hover:bg-[#dcebf8] active:bg-[#c4dcf1]'

/** Навёл или поставил фокус - тренер показывает пояснение. */
export const tells = (info: FocusInfo) => {
  const show = () => useWbFocus.getState().show(info)
  return { onMouseEnter: show, onFocus: show }
}

interface WbButtonProps {
  target?: string
  label: string
  hint?: string
  glyph?: GlyphName
  /** Кнопка по умолчанию: WinBox обводит её тёмной рамкой. */
  main?: boolean
  pressed?: boolean
  /** Серая кнопка. Не disabled, чтобы пояснение к ней всё равно можно было прочитать. */
  off?: boolean
  expanded?: boolean
  /** Вместо clickTarget: для кнопок, у которых нет адреса цели. */
  onPress?: () => void
  className?: string
  children?: ReactNode
}

export function WbButton({ target, label, hint, glyph, main, pressed, off, expanded, onPress, className, children }: WbButtonProps) {
  const press = () => {
    if (off) return
    if (onPress) onPress()
    else if (target) clickTarget(target)
  }
  return (
    <button
      type="button"
      data-wb={target}
      aria-label={glyph ? label : undefined}
      title={glyph ? label : undefined}
      aria-disabled={off || undefined}
      aria-pressed={pressed}
      aria-expanded={expanded}
      onClick={press}
      className={cx(
        'flex h-[22px] shrink-0 items-center justify-center whitespace-nowrap',
        glyph ? 'min-w-6 px-0.5' : 'min-w-20 px-2',
        pressed ? 'border border-[#5f5f5f] border-r-[#e8e8e8] border-b-[#e8e8e8] bg-[#cfd8e3]' : RAISED,
        off ? 'cursor-default text-[#8a8a8a]' : !pressed && LIVE,
        main && 'outline outline-[#2f2f2f]',
        FOCUS,
        className,
      )}
      {...tells({ kind: 'button', label, hint })}
    >
      {glyph && <Glyph name={glyph} className={cx(off && 'opacity-35 grayscale')} />}
      {!glyph && label}
      {children}
    </button>
  )
}

/** Пометка «в этой версии по-другому». Само отличие рассказывает тренер, когда на пункт навели. В меню есть место для слова, у вкладок и полей - только точка. */
export function DiffMark({ dot, className }: { dot?: boolean; className?: string }) {
  const version = useApp((s) => s.version)
  const title = `Отличается от RouterOS ${version === 'v6' ? 'v7' : 'v6'}`
  return (
    <span title={title} className={cx('shrink-0', dot ? 'size-[6px] rounded-full bg-[#7466cf]' : 'border border-[#7f72c9] bg-white px-[3px] text-[10px] leading-[11px] text-[#43319c]', className)}>
      {!dot && version}
      <span className="sr-only">{title}</span>
    </span>
  )
}

export function Tabs({ tabs, current, target }: { tabs: { id: string; label: string; diff?: string; hint?: string }[]; current: string | undefined; target: (id: string) => string }) {
  return (
    <div role="tablist" className="flex flex-wrap items-end border-b border-[#a3a3a3] px-1 pt-1">
      {tabs.map((tab) => {
        const active = tab.id === current
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            data-wb={target(tab.id)}
            onClick={() => clickTarget(target(tab.id))}
            className={cx(
              '-ml-px flex items-center gap-1 border border-b-0 border-[#a3a3a3] px-2 whitespace-nowrap first:ml-0',
              active ? 'relative z-[1] -mb-px h-[22px] bg-wb-face' : 'h-5 bg-wb-tab-off hover:bg-[#e6e6e6]',
              FOCUS,
            )}
            {...tells({ kind: 'tab', label: tab.label, hint: tab.hint, diff: tab.diff })}
          >
            {tab.label}
            {tab.diff && <DiffMark dot />}
          </button>
        )
      })}
    </div>
  )
}

/** Слова тренера внутри макета: шрифт и фон приложения, чтобы не приняли за сам WinBox. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="m-2 max-w-[60ch] border border-line bg-paper px-3 py-2 font-sans text-[14px] leading-[1.45] text-ink">{children}</p>
}
