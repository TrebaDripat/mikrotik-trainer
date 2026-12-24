import { memo, useState } from 'react'
import { cx } from '@/shared/cx'
import { useApp } from '@/store'
import { clickTarget } from '../engine/actions'
import { inVersion, visibleTabs, windowDef } from '../engine/lookup'
import type { ListDef, Row, TabDef } from '../engine/types'
import { useCtx } from './context'
import { Glyph } from './icons'
import { FOCUS, Note, SUNKEN, Tabs, tells, WbButton } from './kit'
import { Popup, walkButtons } from './Popup'
import { RowTable } from './RowTable'
import { FILTER_HINT, FIND_HINT, TOOLS } from './texts'

/** Окно со списком: вкладки, панель инструментов, таблица и счётчик записей внизу. */
export const ListWindow = memo(function ListWindow({ defId, tabId, selected }: { defId: string; tabId: string; selected: string | null }) {
  const { version } = useCtx()
  const tabs = visibleTabs(windowDef(defId), version)
  const tab = tabs.find((item) => item.id === tabId) ?? tabs[0]
  return (
    <>
      {tabs.length > 1 && <Tabs current={tab?.id} target={(id) => `win:${defId}/tab:${id}`} tabs={tabs.map((item) => ({ ...item, hint: item.stub }))} />}
      {tab?.list ? <ListTab key={tab.id} base={`win:${defId}/${tab.id}`} tab={tab} list={tab.list} selected={selected} /> : tab?.stub && <Note>{tab.stub}</Note>}
    </>
  )
})

const matches = (row: Row, needle: string) => [row.comment ?? '', row.flags ?? '', ...Object.values(row.cells)].some((text) => text.toLowerCase().includes(needle))
const count = (n: number) => `${n} item${n === 1 ? '' : 's'}`

function ListTab({ base, tab, list, selected }: { base: string; tab: TabDef; list: ListDef; selected: string | null }) {
  const ctx = useCtx()
  const [find, setFind] = useState('')
  const all = list.rows(ctx)
  const needle = find.trim().toLowerCase()
  const rows = needle ? all.filter((row) => matches(row, needle)) : all
  const chosen = rows.some((row) => row.id === selected)
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-1 px-1 py-1">
        {list.add && <AddButton base={base} add={list.add} />}
        {list.collection &&
          (['remove', 'enable', 'disable', 'comment'] as const).filter((id) => !(list.fixed && id === 'remove') && !(list.alwaysOn && (id === 'enable' || id === 'disable'))).map((id) => (
            <WbButton key={id} target={`${base}/btn:${id}`} glyph={id} label={TOOLS[id].label} hint={TOOLS[id].hint} off={!chosen} />
          ))}
        <WbButton glyph="filter" label="Filter" hint={FILTER_HINT} onPress={() => useApp.getState().setMessage({ kind: 'info', text: FILTER_HINT })} />
        {list.buttons
          ?.filter((button) => inVersion(button, ctx.version))
          .map((button) => (
            <WbButton key={button.id} target={`${base}/btn:${button.id}`} label={button.label} hint={button.hint ?? ('stub' in button.run ? button.run.stub : undefined)} off={button.needsRow && !chosen} />
          ))}
        <input
          type="text"
          data-wb={`${base}/find`}
          aria-label="Find"
          placeholder="Find"
          value={find}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => setFind(event.target.value)}
          className={cx('ml-auto h-[21px] w-28 px-1 placeholder:text-[#6f6f6f]', SUNKEN, FOCUS)}
          {...tells({ kind: 'button', label: 'Find', hint: FIND_HINT })}
        />
      </div>
      <RowTable base={base} label={tab.label} columns={list.columns.filter((column) => inVersion(column, ctx.version))} rows={rows} selected={selected} reorder={list.reorder ?? false} empty={needle ? undefined : list.empty} />
      <p className="shrink-0 px-1.5 py-[3px]" role="status">
        {needle ? `${count(rows.length)} out of ${all.length}` : count(all.length)}
        {chosen && ' (1 selected)'}
      </p>
    </>
  )
}

/** Синий плюс. Если вариантов несколько (Interfaces), рядом стрелка и под кнопкой список. */
function AddButton({ base, add }: { base: string; add: NonNullable<ListDef['add']> }) {
  const { version } = useCtx()
  const target = `${base}/btn:add`
  const open = useApp((s) => s.openAddMenu === target)
  const setOpenAddMenu = useApp((s) => s.setOpenAddMenu)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  if (!('menu' in add)) return <WbButton target={target} glyph="add" label={TOOLS.add.label} hint={TOOLS.add.hint} />
  return (
    <div ref={setAnchor} data-control>
      <WbButton target={target} glyph="add" label={TOOLS.add.label} hint={TOOLS.add.hint} expanded={open}>
        <Glyph name="down" className="size-2.5" />
      </WbButton>
      {open && anchor && (
        <Popup anchor={anchor} insideOnly onClose={() => setOpenAddMenu(null)} role="menu" aria-label="Add" className="bg-wb-face py-0.5" onKeyDown={walkButtons}>
          {add.menu
            .filter((item) => inVersion(item, version))
            .map((item) => (
              <button key={item.id} type="button" role="menuitem" data-wb={`${base}/add:${item.id}`} onClick={() => clickTarget(`${base}/add:${item.id}`)} className={cx('block h-5 w-full px-3 text-left whitespace-nowrap hover:bg-wb-select', FOCUS)} {...tells({ kind: 'menu', label: item.label, hint: 'stub' in item.run ? item.run.stub : undefined })}>
                {item.label}
              </button>
            ))}
        </Popup>
      )}
    </div>
  )
}
