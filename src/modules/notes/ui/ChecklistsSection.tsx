import { Check, Copy, RotateCcw } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Panel, Rich, Segmented } from '@/shared/ui'
import { CHECKLISTS } from '../data/checklists'
import { copyText, patchNotes, useNotes } from '../store'

/** Чек-листы на рабочие дни. Отметки живут до закрытия страницы, список можно унести в задачу или чат. */
export function ChecklistsSection() {
  const id = useNotes((s) => s.checklistId)
  const ticked = useNotes((s) => s.ticked)
  const list = CHECKLISTS.find((item) => item.id === id) ?? CHECKLISTS[0]!
  const keyOf = (index: number) => `${list.id}/${index}`
  const done = list.items.filter((_, index) => ticked[keyOf(index)]).length
  const text = [list.title, ...list.items.map((item, index) => `- [${ticked[keyOf(index)] ? 'x' : ' '}] ${item}`)].join('\n')
  const copied = useNotes((s) => s.copied?.text === text && s.copied.ok)
  return (
    <section aria-label="Чек-листы" className="space-y-4">
      <Segmented label="Чек-лист" options={CHECKLISTS.map(({ id: value, title }) => ({ value, label: title }))} value={list.id} onChange={(value) => patchNotes({ checklistId: value })} />
      <Panel className="max-w-[900px] p-4 sm:p-6">
        <h2 className="text-2xl leading-tight font-semibold">{list.title}</h2>
        <p className="mt-1 max-w-[64ch] text-[16px] text-ink-2">{list.about}</p>
        <ol className="mt-3 divide-y divide-line border-y border-line">
          {list.items.map((item, index) => {
            const on = ticked[keyOf(index)] ?? false
            return (
              <li key={item}>
                <label className="flex cursor-pointer gap-3.5 py-2.5 text-[17px] leading-relaxed">
                  <input type="checkbox" checked={on} onChange={() => patchNotes({ ticked: { ...ticked, [keyOf(index)]: !on } })} className="mt-1 size-5 shrink-0 accent-ink" />
                  <span className={cx('max-w-[72ch] min-w-0', on && 'text-ink-3 line-through decoration-ink-3/60')}>
                    <Rich text={item} />
                  </span>
                </label>
              </li>
            )
          })}
        </ol>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px] text-ink-2 tabular-nums">
          <span role="status">
            Сделано: {done} из {list.items.length}
          </span>
          <Button size="sm" className="min-h-9" onClick={() => copyText(text)}>
            {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
            {copied ? 'Скопировано' : 'Скопировать списком'}
          </Button>
          {done > 0 && (
            <Button look="ghost" size="sm" className="min-h-9" onClick={() => patchNotes({ ticked: Object.fromEntries(Object.entries(ticked).filter(([key]) => !key.startsWith(`${list.id}/`))) })}>
              <RotateCcw aria-hidden className="size-4" />
              Снять отметки
            </Button>
          )}
        </div>
      </Panel>
    </section>
  )
}
