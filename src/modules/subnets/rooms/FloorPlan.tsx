import { AnimatePresence, motion } from 'framer-motion'
import { Megaphone, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { hasPlate, hasSpeakerNumber, placeDevices, sightLines, tilesOf, TILES, TOKEN, wallsOf, type Size } from '../logic/floor'
import { addressOf, DEVICE_IDS, problemOf, relation, roomOf, roomsOf, type DeviceId, type Octets } from '../logic/rooms'
import { DEVICE_NAMES, headline } from '../texts/rooms'
import { useSize } from '../ui/useSize'
import { DEVICE_ICONS } from './device-icons'

const part = (tiles: number) => `${(tiles / TILES) * 100}%`
/** Первые стены толще: видно, как комнаты делились пополам раз за разом. */
const THICKNESS: Record<number, number> = { 25: 7, 26: 7, 27: 5, 28: 5, 29: 3, 30: 3 }

const FLOOR = {
  backgroundImage: 'linear-gradient(to right, var(--color-line) 1px, transparent 1px), linear-gradient(to bottom, var(--color-line) 1px, transparent 1px)',
  backgroundSize: `${100 / TILES}% ${100 / TILES}%`,
}

interface FloorPlanProps {
  prefix: number
  octets: Octets
  viewer: DeviceId
  /** Любой адрес внутри выбранной комнаты. */
  room: number
  onViewer: (id: DeviceId) => void
  onRoom: (octet: number) => void
}

/** План этажа: комнаты, стены и устройства на своих адресах. В выбранной комнате горит свет. */
export function FloorPlan({ prefix, octets, viewer, room, onViewer, onRoom }: FloorPlanProps) {
  const [ref, size] = useSize<HTMLDivElement>({ width: 888, height: 452 })
  const chosen = roomOf(room, prefix).index
  return (
    <div ref={ref} role="group" aria-label={`План этажа. ${headline(prefix)}`} className="relative h-[400px] overflow-hidden rounded-md border-[6px] border-ink bg-paper sm:h-[464px]" style={FLOOR}>
      {roomsOf(prefix).map((item) => {
        const tiles = tilesOf(item)
        const width = size ? (tiles.w / TILES) * size.width : 0
        const lit = item.index === chosen
        const tile = { width: `${100 / tiles.w}%`, height: `${100 / tiles.h}%` }
        return (
          <button
            key={item.network}
            type="button"
            tabIndex={-1}
            aria-pressed={lit}
            aria-label={`Комната ${addressOf(item.network)}/${prefix}`}
            onClick={() => onRoom(item.network)}
            className={cx('absolute transition-colors duration-200', !lit && 'bg-ink/12 hover:bg-ink/6')}
            style={{ left: part(tiles.x), top: part(tiles.y), width: part(tiles.w), height: part(tiles.h) }}
          >
            <span className="absolute top-0 left-0 bg-steel/50" style={tile} />
            <span className="absolute right-0 bottom-0 bg-steel/50" style={tile} />
            {hasPlate(width) && (
              <>
                <span className={cx('absolute top-0 left-0 px-1 font-mono text-[13px] leading-[22px] font-semibold', lit ? 'bg-ink text-white' : 'text-ink-2')}>.{item.network}</span>
                <span className={cx('absolute right-1.5 bottom-1 flex items-center gap-1 font-mono text-[13px] leading-none font-semibold', lit ? 'text-ink' : 'text-ink-2')}>
                  <Megaphone aria-hidden className="size-3.5" />
                  {hasSpeakerNumber(width) && `.${item.broadcast}`}
                </span>
              </>
            )}
          </button>
        )
      })}

      <AnimatePresence initial={false}>
        {wallsOf(prefix).map((wall) => {
          const closed = wall.axis === 'x' ? { scaleY: 0 } : { scaleX: 0 }
          const thickness = THICKNESS[wall.born]
          return (
            <motion.span
              key={wall.id}
              initial={closed}
              animate={{ scaleX: 1, scaleY: 1 }}
              exit={closed}
              transition={{ duration: 0.25 }}
              className={cx('pointer-events-none absolute z-10 origin-top-left bg-ink', wall.axis === 'x' ? 'top-0 h-full -translate-x-1/2' : 'left-0 w-full -translate-y-1/2')}
              style={wall.axis === 'x' ? { left: part(wall.at), width: thickness } : { top: part(wall.at), height: thickness }}
            />
          )
        })}
      </AnimatePresence>

      {size && <Devices prefix={prefix} octets={octets} viewer={viewer} size={size} onViewer={onViewer} />}
    </div>
  )
}

/** Устройства и линии взгляда: до соседа линия доходит, в чужую комнату упирается в стену. */
function Devices({ prefix, octets, viewer, size, onViewer }: Pick<FloorPlanProps, 'prefix' | 'octets' | 'viewer' | 'onViewer'> & { size: Size }) {
  const { mode, at } = placeDevices(octets, prefix, size)
  const { w, h } = TOKEN[mode]
  // В тесной комнате обрывки линий только закрыли бы табличку: стены видно и так.
  const roomy = (tilesOf(roomOf(octets[viewer], prefix)).w / TILES) * size.width >= 150
  const sights = sightLines(viewer, octets, prefix, size, at).filter((sight) => sight.reaches || roomy)
  const from = at[viewer]
  const picture = [prefix, viewer, ...DEVICE_IDS.map((id) => octets[id])].join()
  return (
    <>
      <motion.div key={picture} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3, duration: 0.25 }} className="pointer-events-none absolute inset-0 z-20">
        <svg aria-hidden className="absolute inset-0 size-full">
          {sights.map(({ to, reaches, end }) => (
            <line key={to} x1={from.x} y1={from.y} x2={end.x} y2={end.y} className={reaches ? 'stroke-lan' : 'stroke-ink-3'} strokeWidth={reaches ? 4 : 2} strokeDasharray={reaches ? undefined : '5 5'} />
          ))}
        </svg>
        {sights
          .filter((sight) => !sight.reaches)
          .map(({ to, end }) => (
            <span key={to} className={cx('absolute grid -translate-1/2 place-items-center rounded-full bg-ink text-white', mode === 'full' ? 'size-5' : 'size-3.5')} style={{ left: end.x, top: end.y }}>
              <X aria-hidden strokeWidth={3} className={mode === 'full' ? 'size-3.5' : 'size-2.5'} />
            </span>
          ))}
      </motion.div>

      {DEVICE_IDS.map((id) => {
        const Icon = DEVICE_ICONS[id]
        const link = relation(viewer, id, octets, prefix)
        const wrong = problemOf(id, octets, prefix) !== null
        return (
          <motion.button
            key={id}
            type="button"
            initial={false}
            // Двигаем центр фишки: когда она мельчает вместе с комнатами, устройство остаётся на своём адресе.
            animate={{ x: at[id].x, y: at[id].y }}
            transition={{ duration: 0.7, ease: [0.3, 0, 0.2, 1] }}
            aria-pressed={id === viewer}
            aria-label={`${DEVICE_NAMES[id]}, ${addressOf(octets[id])}`}
            title={`${DEVICE_NAMES[id]}, ${addressOf(octets[id])}`}
            onClick={() => onViewer(id)}
            className={cx(
              'absolute top-0 left-0 z-30 flex -translate-1/2 items-center justify-center overflow-hidden border-2 transition-colors duration-200',
              mode === 'full' ? 'gap-2 rounded-lg' : 'gap-1 rounded-md',
              wrong ? 'border-bad bg-bad-soft text-bad' : id === viewer ? 'border-ink bg-tape text-ink' : link === 'direct' ? 'border-lan bg-lan-soft text-ink' : 'border-steel bg-paper text-ink-2 hover:border-ink-3',
            )}
            style={{ width: w, height: h }}
          >
            <Icon aria-hidden className={mode === 'full' ? 'size-6 shrink-0' : 'size-4 shrink-0'} />
            {mode === 'full' && (
              <span className="text-left leading-none">
                <span className="block text-sm leading-none font-semibold">{DEVICE_NAMES[id]}</span>
                <span className="mt-1 block font-mono text-sm leading-none">.{octets[id]}</span>
              </span>
            )}
            {mode === 'chip' && <span className="font-mono text-[13px] leading-none font-semibold">.{octets[id]}</span>}
          </motion.button>
        )
      })}
    </>
  )
}
