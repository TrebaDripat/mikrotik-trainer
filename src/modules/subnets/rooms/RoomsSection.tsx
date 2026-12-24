import { useCallback } from 'react'
import { Panel, PlainTalk } from '@/shared/ui'
import { useApp } from '@/store'
import { roomOf, type DeviceId } from '../logic/rooms'
import { headline, plainTalk, SPECIAL_MASKS, TRY_IT, WALL_NOTE } from '../texts/rooms'
import { DeviceTable } from './DeviceTable'
import { FloorPlan } from './FloorPlan'
import { MaskSlider } from './MaskSlider'
import { RoomCloseUp } from './RoomCloseUp'

/** «Комната и перегородки»: ползунок маски ставит стены, адрес решает, в какой комнате устройство. */
export function RoomsSection() {
  const { prefix, octets, viewer, room } = useApp((state) => state.subnets)
  const setSubnets = useApp((state) => state.setSubnets)
  const chosen = room ?? octets[viewer]

  const move = useCallback(
    (id: DeviceId, octet: number) => {
      const { octets: current, viewer: eyes } = useApp.getState().subnets
      // Свет зажигаем в той комнате, куда устройство пришло.
      if (current[id] !== octet) setSubnets({ octets: { ...current, [id]: octet }, room: id === eyes ? null : octet })
    },
    [setSubnets],
  )

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 items-center gap-x-10 gap-y-3 lg:grid-cols-[23rem_minmax(0,1fr)] xl:grid-cols-[28rem_minmax(0,1fr)]">
        <div>
          <h2 className="text-2xl leading-tight font-semibold">{headline(prefix)}</h2>
          <p className="mt-1 text-[15px] text-ink-2">Каждый шаг ползунка делит комнаты пополам.</p>
        </div>
        <MaskSlider prefix={prefix} onChange={(next) => setSubnets({ prefix: next })} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_398px] xl:grid-cols-[minmax(0,1fr)_424px]">
        <FloorPlan prefix={prefix} octets={octets} viewer={viewer} room={chosen} onViewer={(id) => setSubnets({ viewer: id, room: null })} onRoom={(octet) => setSubnets({ room: octet })} />
        <div className="space-y-4">
          <Panel className="px-4 pt-3 pb-3">
            <DeviceTable prefix={prefix} octets={octets} viewer={viewer} onMove={move} />
            <p className="border-t border-line pt-2 text-sm text-ink-2">{TRY_IT}</p>
          </Panel>
          <PlainTalk>
            <p>{plainTalk(prefix)}</p>
            {prefix > 24 && <p className="text-[15px]">{WALL_NOTE}</p>}
          </PlainTalk>
        </div>
      </div>

      <RoomCloseUp room={roomOf(chosen, prefix)} octets={octets} onRoom={(octet) => setSubnets({ room: octet })} />

      <dl className="grid gap-x-8 gap-y-2 px-1 text-[15px] md:grid-cols-2">
        {SPECIAL_MASKS.map(({ mask, text }) => (
          <div key={mask} className="flex gap-3">
            <dt className="font-mono font-semibold">{mask}</dt>
            <dd className="max-w-[60ch] text-ink-2">{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
