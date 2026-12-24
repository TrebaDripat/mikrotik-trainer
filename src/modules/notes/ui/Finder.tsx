import { useEffect, useId, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { cx } from '@/shared/cx'
import { Panel } from '@/shared/ui'
import { useWide } from './useWide'

interface Props<T> {
  /** Что в списке: для чтения вслух. */
  label: string
  /** Поле поиска над списком. */
  head?: ReactNode
  groups: { title?: string; items: readonly T[] }[]
  openId: string | null
  onOpen: (id: string) => void
  row: (item: T) => ReactNode
  /** Кнопка в конце строки. */
  side?: (item: T, active: boolean) => ReactNode
  detail: (item: T) => ReactNode
  /** Открыть первое найденное и на узком экране, где карточка раскрывается под строкой. */
  eager?: boolean
  empty?: ReactNode
  columns?: string
}

/** Список слева, карточка справа: ищешь глазами слева, читаешь справа, ничего не прокручивая. Внутри обычные radio, поэтому работают стрелки. */
export function Finder<T extends { id: string }>({ label, head, groups, openId, onOpen, row, side, detail, eager, empty, columns = 'min-[820px]:grid-cols-[minmax(0,7fr)_minmax(0,9fr)]' }: Props<T>) {
  const wide = useWide()
  const name = useId()
  const items = groups.flatMap((group) => group.items)
  const open = items.find((item) => item.id === openId) ?? (wide || eager ? items[0] : undefined)
  const shownId = open?.id

  // Выбрали стрелкой или вернулись из терминала: строка не должна прятаться за краем списка.
  useEffect(() => {
    if (openId) document.getElementById(`${name}${openId}`)?.scrollIntoView({ block: 'nearest' })
  }, [name, openId])

  return (
    <div className={cx('grid min-h-0 flex-1 gap-3 min-[820px]:grid-rows-[minmax(0,1fr)]', columns)}>
      <Panel className="flex min-h-0 min-w-0 flex-col overflow-hidden">
        {head}
        {/* relative держит скрытые radio внутри списка: иначе они растягивали бы страницу под экраном. */}
        <div role="radiogroup" aria-label={label} className="relative min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
          {items.length === 0 && empty}
          {groups.map((group, index) => (
            <section key={group.title ?? index}>
              {group.title && <h2 className="sticky top-0 z-1 border-b border-line bg-sunken px-3.5 py-1.5 text-[15px] font-semibold">{group.title}</h2>}
              <ul>
                {group.items.map((item) => {
                  const active = item.id === shownId
                  return (
                    <li key={item.id} id={`${name}${item.id}`} className="border-b border-line">
                      <div className={cx('flex items-center transition-colors duration-150 has-focus-visible:ring-2 has-focus-visible:ring-tape has-focus-visible:ring-inset', active ? 'bg-ink text-white' : 'hover:bg-sunken')}>
                        <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer flex-col justify-center py-1.5 pl-3.5">
                          <input type="radio" name={name} className="sr-only" checked={active} onChange={() => onOpen(item.id)} />
                          {row(item)}
                        </label>
                        <span className={cx('flex shrink-0 items-center pr-1.5 pl-2', active && '[&_button]:text-steel! [&_button:hover]:bg-white/12! [&_button:hover]:text-white!')}>{side?.(item, active)}</span>
                      </div>
                      {active && !wide && <div className="border-t border-line px-3.5 py-4">{detail(item)}</div>}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </Panel>
      {wide && open && (
        <Panel key={open.id} aria-label="Подробно" className="min-h-0 min-w-0 overflow-y-auto px-5 py-4 [scrollbar-width:thin]">
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16 }}>
            {detail(open)}
          </motion.div>
        </Panel>
      )}
    </div>
  )
}
