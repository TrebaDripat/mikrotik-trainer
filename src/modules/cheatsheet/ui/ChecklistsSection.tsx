import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Panel, Rich, Segmented } from '@/shared/ui'
import { CHECKLISTS } from '../data/checklists'
import { patchCheatsheet, useCheatsheet } from '../store'

/** Чек-листы на рабочие дни: открыл, прошёл по пунктам, отметил. */
export function ChecklistsSection() {
  const [id, setId] = useState(CHECKLISTS[0]!.id)
  const ticked = useCheatsheet((state) => state.ticked)
  const list = CHECKLISTS.find((item) => item.id === id)!
  const keyOf = (item: string) => `list-${list.id}/${item}`
  const done = list.items.filter((item) => ticked[keyOf(item.id)]).length
  const clear = () => patchCheatsheet({ ticked: Object.fromEntries(Object.entries(ticked).filter(([key]) => !key.startsWith(`list-${list.id}/`))) })
  return (
    <section aria-label="Чек-листы" className="space-y-4">
      <Segmented label="Чек-лист" options={CHECKLISTS.map((item) => ({ value: item.id, label: item.title }))} value={id} onChange={setId} />
      <Panel className="max-w-[860px] p-4 sm:p-6">
        <h2 className="text-2xl leading-tight font-semibold">{list.title}</h2>
        <p className="mt-1 max-w-[64ch] text-[16px] text-ink-2">{list.about}</p>
        <ol className="mt-3 divide-y divide-line border-y border-line">
          {list.items.map((item) => {
            const on = ticked[keyOf(item.id)] ?? false
            return (
              <li key={item.id}>
                <label className="flex cursor-pointer gap-3.5 py-3 text-[17px] leading-relaxed">
                  <input type="checkbox" checked={on} onChange={() => patchCheatsheet({ ticked: { ...ticked, [keyOf(item.id)]: !on } })} className="mt-1.5 size-4.5 shrink-0 accent-ink" />
                  <span className={cx('max-w-[66ch]', on && 'text-ink-3 line-through decoration-ink-3/60')}>
                    <Rich text={item.text} />
                  </span>
                </label>
              </li>
            )
          })}
        </ol>
        <div className="mt-3 flex min-h-9 flex-wrap items-center gap-x-4 text-[15px] text-ink-2 tabular-nums">
          <span role="status">
            Сделано: {done} из {list.items.length}
          </span>
          {done > 0 && (
            <Button look="ghost" size="sm" className="min-h-9" onClick={clear}>
              <RotateCcw aria-hidden className="size-4" />
              Снять отметки
            </Button>
          )}
        </div>
      </Panel>
    </section>
  )
}
