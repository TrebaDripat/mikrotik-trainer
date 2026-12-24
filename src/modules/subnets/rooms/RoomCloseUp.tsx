import { ChevronLeft, ChevronRight, DoorClosed, Megaphone, Router } from 'lucide-react'
import { cx } from '@/shared/cx'
import { maskText } from '@/shared/net/ip'
import { AddressChip, IconButton, Panel } from '@/shared/ui'
import { addressOf, hasRouter, roomCount, roomStrip, routerSeat, type Octets, type Room, type StripCell } from '../logic/rooms'
import { DEVICE_NAMES, ROUTER_AWAY, ROUTER_HERE, seatsText } from '../texts/rooms'
import { WbField } from '../ui/WbField'
import { DEVICE_ICONS } from './device-icons'

/** Выбранная комната крупно: табличка, места, громкоговоритель - и те же числа словами. */
export function RoomCloseUp({ room, octets, onRoom }: { room: Room; octets: Octets; onRoom: (octet: number) => void }) {
  const total = roomCount(room.prefix)
  const seat = routerSeat(room, octets)
  const inside = hasRouter(room, octets)
  const numbers = [
    { term: 'Адрес сети', value: addressOf(room.network) },
    { term: 'Первый адрес', value: addressOf(room.first) },
    { term: 'Последний адрес', value: addressOf(room.last) },
    { term: 'Широковещательный', value: addressOf(room.broadcast) },
    { term: 'Мест', value: String(room.seats) },
    { term: 'Маска', value: maskText(room.prefix) },
  ]
  return (
    <Panel className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
          Комната <AddressChip ip={addressOf(room.network)} mask={room.prefix} />
        </h3>
        <div className="flex items-center gap-2 text-[15px] text-ink-2 tabular-nums">
          <IconButton label="Предыдущая комната" disabled={room.index === 0} onClick={() => onRoom(room.network - room.size)}>
            <ChevronLeft aria-hidden className="size-5 shrink-0" />
          </IconButton>
          {room.index + 1} из {total}
          <IconButton label="Следующая комната" disabled={room.index === total - 1} onClick={() => onRoom(room.network + room.size)}>
            <ChevronRight aria-hidden className="size-5 shrink-0" />
          </IconButton>
        </div>
        <p className={cx('flex items-center gap-2 text-[15px]', inside ? 'text-lan' : 'text-ink-2')}>
          <Router aria-hidden className="size-5 shrink-0" />
          {inside ? ROUTER_HERE : ROUTER_AWAY}
        </p>
      </div>

      <ol className="mt-3 flex flex-wrap gap-[3px] rounded-md border-4 border-ink bg-line" aria-label="Места в комнате по порядку">
        {roomStrip(room, octets).map((cell) => (
          <Cell key={cell.kind === 'gap' ? `gap${cell.from}` : cell.octet} cell={cell} room={room} />
        ))}
      </ol>

      <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-4">
        <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 xl:grid-cols-6">
          {numbers.map(({ term, value }) => (
            <div key={term}>
              <dt className="text-sm text-ink-2">{term}</dt>
              <dd className="font-mono text-[15px] font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <p className="text-sm text-ink-2">
            IP &gt; Addresses, {inside ? 'адрес роутера в этой комнате' : 'чтобы роутер зашёл в эту комнату'}
          </p>
          {seat === null ? <p className="mt-1 text-[15px]">Все места заняты, роутеру сесть некуда.</p> : <WbField label="Address" value={`${addressOf(seat)}/${room.prefix}`} />}
        </div>
      </div>
    </Panel>
  )
}

function Cell({ cell, room }: { cell: StripCell; room: Room }) {
  if (cell.kind === 'gap') {
    return (
      <li className="grid min-h-[92px] min-w-20 flex-[2] place-content-center bg-sunken px-2 text-center text-sm text-ink-2">
        <span className="font-mono">
          .{cell.from}–.{cell.to}
        </span>
        <span>ещё {seatsText(cell.count)}</span>
      </li>
    )
  }
  const service = cell.kind !== 'seat'
  const device = cell.devices[0]
  const Icon = device ? DEVICE_ICONS[device] : cell.kind === 'door' ? DoorClosed : cell.kind === 'speaker' ? Megaphone : null
  const caption = device ? cell.devices.map((id) => DEVICE_NAMES[id]).join(' и ') : cell.kind === 'door' ? 'адрес сети' : cell.kind === 'speaker' ? 'слышат все' : 'свободно'
  const wrong = service ? cell.devices.length > 0 : cell.devices.length > 1
  const edge = cell.octet === room.first ? 'первый' : cell.octet === room.last ? 'последний' : null
  return (
    <li className={cx('flex min-h-[92px] min-w-24 flex-1 flex-col items-center justify-center gap-0.5 px-2 py-2 text-center', wrong ? 'bg-bad-soft text-bad' : service ? 'bg-ink text-white' : 'bg-paper')}>
      <span className="font-mono text-[17px] font-semibold">.{cell.octet}</span>
      {Icon && <Icon aria-hidden className="size-5" />}
      <span className={cx('text-sm leading-tight', !service && !device && 'text-ink-3')}>{caption}</span>
      {edge && !service && <span className="text-sm leading-tight text-ink-2">{edge}</span>}
    </li>
  )
}
