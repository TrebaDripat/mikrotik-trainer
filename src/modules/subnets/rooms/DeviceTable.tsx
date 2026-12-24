import { useEffect, useId, useState } from 'react'
import { BrickWall, Check, TriangleAlert, Unlink } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Tape } from '@/shared/ui'
import { DEVICE_IDS, parseOctet, relation, type DeviceId, type Octets, type Relation } from '../logic/rooms'
import { DEVICE_NAMES, outsideText, problemText, relationText } from '../texts/rooms'
import { DEVICE_ICONS } from './device-icons'

const LINK_LOOK = {
  direct: { Icon: Check, className: 'font-semibold text-lan' },
  wall: { Icon: BrickWall, className: 'text-ink-2' },
  broken: { Icon: Unlink, className: 'text-ink-2' },
}

interface DeviceTableProps {
  prefix: number
  octets: Octets
  viewer: DeviceId
  onMove: (id: DeviceId, octet: number) => void
}

/** Кого видно из выбранного устройства; здесь же меняется последнее число адреса. */
export function DeviceTable({ prefix, octets, viewer, onMove }: DeviceTableProps) {
  return (
    <table className="w-full table-fixed border-collapse text-[15px]">
      <caption className="pb-1.5 text-left text-[17px] font-semibold">Кого видит {DEVICE_NAMES[viewer].toLowerCase()}</caption>
      <colgroup>
        <col className="w-[7.25rem]" />
        <col className="w-20 sm:w-[9.75rem]" />
        <col />
      </colgroup>
      <thead className="sr-only">
        <tr>
          <th scope="col">Устройство</th>
          <th scope="col">Адрес</th>
          <th scope="col">Связь</th>
        </tr>
      </thead>
      <tbody>
        {DEVICE_IDS.map((id) => (
          <DeviceRow
            key={id}
            id={id}
            octet={octets[id]}
            link={relation(viewer, id, octets, prefix)}
            linkText={relationText(viewer, id, relation(viewer, id, octets, prefix))}
            problem={problemText(id, octets, prefix)}
            onMove={onMove}
          />
        ))}
      </tbody>
    </table>
  )
}

function DeviceRow({ id, octet, link, linkText, problem, onMove }: { id: DeviceId; octet: number; link: Relation; linkText: string; problem: string | null; onMove: (id: DeviceId, octet: number) => void }) {
  const fieldId = useId()
  const noteId = `${fieldId}-note`
  /** Пока ученик печатает, в поле черновик; null - показываем адрес с плана. */
  const [draft, setDraft] = useState<string | null>(null)
  const typed = draft === null ? octet : parseOctet(draft)
  const note = typed === null ? outsideText(octet) : problem
  const Icon = DEVICE_ICONS[id]

  // Ждём, пока число допишут: иначе на пути к .254 устройство забежало бы на .2 и .25.
  useEffect(() => {
    if (draft === null || typed === null) return
    const timer = setTimeout(() => {
      onMove(id, typed)
      setDraft(null)
    }, 400)
    return () => clearTimeout(timer)
  }, [draft, typed, id, onMove])

  return (
    <>
      <tr className="border-t border-line">
        <th scope="row" className="py-1.5 pr-2 text-left font-medium">
          <span className="flex items-center gap-2">
            <Icon aria-hidden className="size-5 shrink-0 text-ink-2" />
            {DEVICE_NAMES[id]}
          </span>
        </th>
        <td className="py-1.5 pr-2 whitespace-nowrap">
          <label htmlFor={fieldId} className="font-mono text-[13px] text-ink-2">
            <span className="sr-only">{DEVICE_NAMES[id]}: последнее число адреса</span> <span className="max-sm:sr-only">192.168.88</span>.
          </label>
          <input
            id={fieldId}
            type="number"
            min={0}
            max={255}
            value={draft ?? octet}
            aria-invalid={note !== null}
            aria-describedby={note ? noteId : undefined}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => {
              if (draft === null || typed === null) return
              onMove(id, typed)
              setDraft(null)
            }}
            className={cx('ml-0.5 h-9 w-15 rounded-md border bg-paper pl-1.5 font-mono text-[15px] font-semibold text-ink', note ? 'border-2 border-bad' : 'border-steel hover:border-ink-3')}
          />
        </td>
        <td className="py-1.5 text-sm leading-tight">
          {link === 'self' ? (
            <Tape>{linkText}</Tape>
          ) : (
            <span className={cx('flex items-center gap-1.5', LINK_LOOK[link].className)}>
              <LinkIcon link={link} />
              {linkText}
            </span>
          )}
        </td>
      </tr>
      {note && (
        <tr>
          <td colSpan={3} className="pb-2">
            <p id={noteId} role="status" className="flex gap-2 rounded-md bg-bad-soft px-2.5 py-2 text-sm leading-snug text-bad">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {note}
            </p>
          </td>
        </tr>
      )}
    </>
  )
}

function LinkIcon({ link }: { link: Exclude<Relation, 'self'> }) {
  const { Icon } = LINK_LOOK[link]
  return <Icon aria-hidden className="size-4 shrink-0" />
}
