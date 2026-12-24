import { Panel, Tape } from '@/shared/ui'
import { inspect, type FieldView } from '../label'
import { Value } from '../scene/Value'
import type { Step } from '../scenarios/types'

function Fields({ title, fields }: { title: string; fields: FieldView[] }) {
  return (
    <>
      <h4 className="mt-1.5 border-t border-line pt-1.5 text-[15px] font-semibold">{title}</h4>
      <dl className="text-[15px]">
        {fields.map((field) => (
          <div key={field.id} className="grid grid-cols-[44px_minmax(0,1fr)] leading-[25px]">
            <dt className="text-ink-2">{field.label}</dt>
            <dd className="flex flex-wrap items-center gap-x-2">
              <Value text={field.value} />
              {field.was !== undefined && (
                <>
                  <Tape className="px-1.5 py-0">сменили</Tape>
                  <span className="w-full text-sm leading-5 text-ink-2">
                    было <del className="font-mono">{field.was}</del>
                  </span>
                </>
              )}
              <span className="text-sm leading-5 text-ink-2">{field.about}</span>
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}

/** «Осмотр посылки»: все поля наклейки по одному, каждое с пояснением. */
export function Inspector({ steps, index }: { steps: Step[]; index: number }) {
  const { parcel } = steps[index]!
  const fields = inspect(steps, index)
  return (
    <Panel className="px-4 py-3">
      <h3 className="text-[17px] font-semibold">Осмотр посылки</h3>
      <p className="text-[15px]">
        <span className="text-ink-2">Внутри:</span> «{parcel.inside}»
      </p>
      {parcel.ttl !== undefined && (
        <p className="text-[15px]">
          <span className="text-ink-2">Запас прыжков, TTL:</span> <span className="font-mono">{parcel.ttl}</span>
        </p>
      )}
      <Fields title="От кого" fields={fields.filter((field) => field.id.startsWith('from'))} />
      <Fields title="Кому" fields={fields.filter((field) => field.id.startsWith('to'))} />
    </Panel>
  )
}
