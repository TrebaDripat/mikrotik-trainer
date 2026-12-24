import { memo } from 'react'
import { wizardPages } from '../engine/actions'
import { wizardDef } from '../engine/lookup'
import type { Draft } from '../engine/types'
import { useCtx } from './context'
import { Field } from './fields/Field'
import { WbButton } from './kit'
import { BUTTONS } from './texts'

/** Мастер вроде DHCP Setup: одна фраза, одно поле, кнопки Back, Next и Cancel. */
export const WizardWindow = memo(function WizardWindow({ defId, pageId, draft }: { defId: string; pageId: string; draft: Draft }) {
  const ctx = useCtx()
  const def = wizardDef(defId)
  const host = `wiz:${defId}`
  const pages = wizardPages(def, draft, ctx)
  const at = pages.findIndex((page) => page.id === pageId)
  const page = pages[at]
  return (
    <div className="flex w-[430px] max-w-full flex-col gap-3 p-2.5">
      <div className="min-h-[74px]">
        <p role={page ? undefined : 'status'} className="mb-3">
          {page ? page.text : def.doneText}
        </p>
        {page && (
          <div className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-1.5 gap-y-1">
            <Field key={page.id} host={host} field={page.field} draft={draft} />
          </div>
        )}
      </div>
      <div className="flex justify-end gap-1.5">
        {page ? (
          <>
            <WbButton target={`${host}/btn:back`} {...BUTTONS.back} off={at === 0} />
            <WbButton target={`${host}/btn:next`} {...BUTTONS.next} main />
            <WbButton target={`${host}/btn:cancel`} {...BUTTONS.quit} />
          </>
        ) : (
          <WbButton target={`${host}/btn:ok`} label="OK" main />
        )}
      </div>
    </div>
  )
})
