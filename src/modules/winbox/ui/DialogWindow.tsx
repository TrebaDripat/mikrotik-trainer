import { memo, useLayoutEffect, useRef, useState } from 'react'
import { cx } from '@/shared/cx'
import { dialogDef, inVersion, visibleTabs } from '../engine/lookup'
import type { Ctx, DialogDef, Draft, FieldDef } from '../engine/types'
import { useCtx } from './context'
import { Field } from './fields/Field'
import { Note, Tabs, WbButton } from './kit'
import { BUTTONS } from './texts'

const isVisible = (field: FieldDef, draft: Draft, ctx: Ctx) => inVersion(field, ctx.version) && (!('when' in field) || (field.when?.(draft, ctx) ?? true))

interface DialogWindowProps {
  defId: string
  tabId: string
  itemId: string | null
  draft: Draft
}

/** Диалог записи: слева вкладки и поля, справа столбик кнопок, внизу ячейки состояния. */
export const DialogWindow = memo(function DialogWindow({ defId, tabId, itemId, draft }: DialogWindowProps) {
  const ctx = useCtx()
  const def = dialogDef(defId)
  const host = `dlg:${defId}`
  const locked = itemId !== null && (def.locked?.(itemId, ctx) ?? false)
  const tabs = visibleTabs(def, ctx.version)
  const tab = tabs.find((item) => item.id === tabId) ?? tabs[0]
  const fields = tab?.fields?.filter((field) => isVisible(field, draft, ctx))
  const cells = def.status?.(draft, ctx, itemId) ?? []

  // Окно не должно прыгать, когда с длинной вкладки переходят на короткую: держим самую большую высоту.
  const panel = useRef<HTMLDivElement>(null)
  const [tallest, setTallest] = useState(0)
  useLayoutEffect(() => {
    const height = panel.current?.offsetHeight ?? 0
    if (height > tallest) setTallest(height)
  }, [tallest, tab, fields?.length])

  return (
    <>
      <div className="flex min-h-0 gap-2.5 p-2 pt-1.5">
        <div className="flex min-w-0 flex-col" style={{ width: def.width ?? 400 }}>
          {tabs.length > 1 && <Tabs tabs={tabs.map((item) => ({ ...item, hint: item.stub }))} current={tab?.id} target={(id) => `${host}/tab:${id}`} />}
          <div ref={panel} style={{ minHeight: tallest || undefined }} className={cx('flex-1', tabs.length > 1 && 'border border-t-0 border-[#a3a3a3]')}>
            {fields && fields.length > 0 && (
              <div className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-1.5 gap-y-[3px] p-2">
                {fields.map((field) => (
                  <Field key={`${tab?.id}.${field.key}`} host={host} field={field} draft={draft} itemId={itemId} locked={locked} />
                ))}
              </div>
            )}
            {tab?.stub && <Note>{tab.stub}</Note>}
          </div>
        </div>
        <SideButtons def={def} host={host} draft={draft} itemId={itemId} locked={locked} />
      </div>
      {cells.length > 0 && (
        <p role="status" aria-label="Состояние записи" className="flex shrink-0 border-t border-[#a3a3a3]">
          {cells.map((cell, index) => (
            <span key={index} className="h-[19px] min-w-0 flex-1 truncate border-r border-[#c2c2c2] px-1.5 leading-[19px] last:border-r-0">
              {cell}
            </span>
          ))}
        </p>
      )}
    </>
  )
})

type StandardButton = 'ok' | 'cancel' | 'apply' | 'disable' | 'comment' | 'copy' | 'remove'

/** Кнопки группами, как в WinBox. Динамическую запись менять нельзя: остаётся OK и свои кнопки диалога. */
function SideButtons({ def, host, draft, itemId, locked }: { def: DialogDef; host: string; draft: Draft; itemId: string | null; locked: boolean }) {
  const ctx = useCtx()
  const isNew = itemId === null
  const absent: StandardButton[] = def.without?.(itemId, ctx) ?? []
  const present = (...ids: StandardButton[]) => ids.filter((id) => !absent.includes(id)).map((id) => button(id, isNew && id !== 'disable'))
  const button = (id: StandardButton, off = false) => {
    const text = id === 'disable' && draft.disabled ? BUTTONS.enable : BUTTONS[id]
    const own = id === 'ok' || id === 'cancel' || id === 'apply' ? def.standard?.[id] : undefined
    return own === false ? null : <WbButton key={id} target={`${host}/btn:${id}`} label={own ?? text.label} hint={text.hint} main={id === 'ok'} off={off} />
  }
  const custom = (def.buttons ?? []).filter((item) => inVersion(item, ctx.version))
  const groups = [
    (locked ? [button('ok')] : [button('ok'), button('cancel'), button('apply')]).filter(Boolean),
    ...(def.collection && !locked ? [present('disable', 'comment'), present('copy', 'remove')] : []),
    custom.map((item) => (
      <WbButton key={item.id} target={`${host}/btn:${item.id}`} label={item.label} hint={item.hint ?? ('stub' in item.run ? item.run.stub : undefined)} off={!(item.enabled?.(ctx, draft, itemId) ?? true)} />
    )),
  ]
  return (
    <div className="flex w-max shrink-0 flex-col gap-3 pt-0.5 pr-0.5">
      {groups
        .filter((group) => group.length > 0)
        .map((group, index) => (
          <div key={index} className="flex flex-col gap-1">
            {group}
          </div>
        ))}
    </div>
  )
}
