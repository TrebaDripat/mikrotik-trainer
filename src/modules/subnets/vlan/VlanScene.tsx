import { motion, useReducedMotion } from 'framer-motion'
import { Laptop, Monitor, Server, Wifi, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Tape } from '@/shared/ui'
import { otherVlan, STAND_HOSTS, TRUNK_PORT, VLANS, type Flight, type HostKey, type Side, type Stand, type VlanId } from '../logic/vlan'
import { HOST_NAMES, VLAN_NAMES } from '../texts/vlan'
import { Packet } from '../ui/Packet'
import { useSize } from '../ui/useSize'
import { hostX, laneY, packetPath, portX, rowY, SCENE, trunkPortX, tube } from './scene-layout'

export const HOST_ICONS: Record<HostKey, LucideIcon> = { accountant: Monitor, director: Monitor, guestLaptop: Laptop, server: Server, guestAp: Wifi }

/** Полёт пакета между двумя остановками, в секундах. */
const FLIGHT = 0.9

/** Порты, на которые сейчас показывают мышкой: на схеме или в таблице WinBox. */
export interface Hot {
  side: Side
  ports: string[]
}

interface VlanSceneProps {
  stand: Stand
  flights: Flight[]
  index: number
  from: HostKey
  to: HostKey
  hot: Hot | null
  hint: boolean
  onHot: (hot: Hot | null) => void
  onPort: (id: HostKey) => void
  onTrunk: (vlan: VlanId) => void
}

export function VlanScene({ stand, flights, index, from, to, hot, hint, onHot, onPort, onTrunk }: VlanSceneProps) {
  const [ref, size] = useSize<HTMLDivElement>({ width: 1200, height: SCENE.height })
  // Узкой рамке сцену уменьшаем целиком: обрезанный свитч хуже, чем чуть меньшие буквы. Мельче 0,82 уже не прочитать, дальше прокрутка.
  const scale = Math.min(1, Math.max(0.82, (size?.width ?? SCENE.minWidth) / SCENE.minWidth))
  const width = Math.max(SCENE.minWidth, (size?.width ?? 0) / scale)
  const calm = useReducedMotion()
  const isHot = (side: Side, port: string) => hot?.side === side && hot.ports.includes(port)
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-paper px-4 py-3" role="group" aria-label="Схема: два свитча и один кабель">
      <div ref={ref} style={{ height: SCENE.height * scale }}>
        {size && (
          <div className="relative origin-top-left" style={{ width, height: SCENE.height, transform: scale === 1 ? undefined : `scale(${scale})` }}>
            <svg aria-hidden className="absolute inset-0 size-full">
              {STAND_HOSTS.map((host) => (
                <line key={host.id} x1={hostX(host.side, width)} x2={portX(host.side, width)} y1={rowY(host.id)} y2={rowY(host.id)} className="stroke-steel" strokeWidth={6} />
              ))}
            </svg>

            <Trunk width={width} stand={stand} onTrunk={onTrunk} />
            {(['left', 'right'] as const).map((side) => (
              <div key={side}>
                <div className="absolute rounded-xl bg-ink" style={{ left: side === 'left' ? SCENE.switchLeft : width - SCENE.switchLeft - SCENE.switchWidth, width: SCENE.switchWidth, top: 0, height: SCENE.height }}>
                  <p className={cx('px-3 pt-1.5 text-sm font-semibold text-white', side === 'right' && 'text-right')}>{side === 'left' ? 'Свитч 1' : 'Свитч 2'}</p>
                </div>
                <p className="absolute -translate-x-1/2 text-sm text-steel" style={{ left: portX(side, width), top: rowY(side === 'left' ? 'accountant' : 'server') - SCENE.portHeight / 2 - 24 }}>
                  Access
                </p>
                <div
                  onPointerEnter={() => onHot({ side, ports: [TRUNK_PORT] })}
                  onPointerLeave={() => onHot(null)}
                  className={cx('absolute grid -translate-x-1/2 place-content-center rounded-md bg-steel text-center text-ink', isHot(side, TRUNK_PORT) && 'ring-4 ring-tape')}
                  style={{ left: trunkPortX(side, width), top: tube(width).top, width: SCENE.trunkPortWidth, height: SCENE.tubeHeight }}
                >
                  <span className="font-mono text-[13px] leading-tight">{TRUNK_PORT}</span>
                  <span className="text-sm leading-tight font-semibold">Trunk</span>
                </div>
              </div>
            ))}

            {STAND_HOSTS.map((host) => {
              const vlan = stand.access[host.id]
              const Icon = HOST_ICONS[host.id]
              const role = host.id === from ? 'от кого' : host.id === to ? 'кому' : null
              return (
                <div key={host.id}>
                  <div className="absolute flex -translate-1/2 flex-col items-center rounded-lg bg-paper px-1 text-center" style={{ left: hostX(host.side, width), top: rowY(host.id), width: SCENE.hostWidth }}>
                    <Icon aria-hidden className="size-8" strokeWidth={1.6} />
                    <span className="text-sm leading-tight font-medium">{HOST_NAMES[host.id]}</span>
                    {role && <span className="mt-0.5 rounded bg-ink px-1.5 text-[13px] leading-[18px] font-semibold text-white">{role}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onPort(host.id)}
                    onPointerEnter={() => onHot({ side: host.side, ports: [host.port] })}
                    onPointerLeave={() => onHot(null)}
                    onFocus={() => onHot({ side: host.side, ports: [host.port] })}
                    onBlur={() => onHot(null)}
                    aria-label={`Порт ${host.port}, ${HOST_NAMES[host.id]}: VLAN ${vlan} «${VLAN_NAMES[vlan]}». Переключить на VLAN ${otherVlan(vlan)}`}
                    className={cx(
                      'absolute -translate-1/2 rounded-md text-center leading-tight transition-[background-color,box-shadow] duration-150 hover:brightness-110',
                      vlan === 10 ? 'bg-office text-white' : 'bg-guest-fill text-ink',
                      isHot(host.side, host.port) && 'ring-4 ring-tape',
                    )}
                    style={{ left: portX(host.side, width), top: rowY(host.id), width: SCENE.portWidth, height: SCENE.portHeight }}
                  >
                    <span className="block font-mono text-[13px]">{host.port}</span>
                    <span className="block text-[15px] font-semibold">VLAN {vlan}</span>
                  </button>
                  {hint && host.id === 'accountant' && (
                    <Tape className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap" style={{ left: portX(host.side, width) + 6, top: rowY(host.id) - 48 }}>
                      щёлкни: сменит цвет
                    </Tape>
                  )}
                </div>
              )
            })}

            {flights.map((flight, order) => {
              const at = Math.min(index, flight.steps.length - 1)
              const step = flight.steps[at]!
              const queue = flights.slice(0, order).filter((other) => other.tag === flight.tag && other.to === flight.to).length
              const path = packetPath(flight, at, queue, width)
              const start = packetPath(flight, 0, queue, width)[0]!
              return (
                <motion.div
                  key={`${flight.from}-${flight.to}`}
                  className="pointer-events-none absolute top-0 left-0 z-20 -translate-1/2"
                  initial={{ x: start.x, y: start.y }}
                  animate={{ x: [null, ...path.map((point) => point.x)], y: [null, ...path.map((point) => point.y)] }}
                  transition={{ duration: at === 0 ? 0 : FLIGHT, ease: 'easeInOut' }}
                >
                  <Packet icon={HOST_ICONS[flight.from]} tag={step.tag} stopped={step.event === 'not-allowed' || step.event === 'wrong-colour'} delay={at === 0 || calm ? 0 : FLIGHT} />
                </motion.div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

/** Кабель в разрезе: снаружи один, внутри две цветные жилы. Снятая галочка обрывает жилу. */
function Trunk({ width, stand, onTrunk }: { width: number; stand: Stand; onTrunk: (vlan: VlanId) => void }) {
  const place = tube(width)
  return (
    <>
      {/* Прижато к кабелю снизу: если галочки не встали в ряд, подпись растёт вверх, а не прячется под кабелем. */}
      <fieldset className="absolute text-center" style={{ left: place.left, width: place.width, bottom: SCENE.height - place.top + 4 }}>
        <legend className="mx-auto text-[15px] font-semibold">Кабель пропускает</legend>
        <div className="flex flex-wrap justify-center gap-x-3">
          {VLANS.map((vlan) => (
            <label key={vlan} className="flex min-h-8 cursor-pointer items-center gap-1.5 text-[15px]">
              <input type="checkbox" checked={stand.trunk[vlan]} onChange={() => onTrunk(vlan)} className={cx('size-5', vlan === 10 ? 'accent-office' : 'accent-guest')} />
              <span className={cx('font-semibold', vlan === 10 ? 'text-office' : 'text-guest')}>VLAN {vlan}</span>
              <span className="max-xl:hidden">{VLAN_NAMES[vlan]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div aria-hidden className="absolute border-y-8 border-ink-2 bg-sunken" style={{ left: place.left, width: place.width, top: place.top, height: SCENE.tubeHeight }} />
      {VLANS.map((vlan) => {
        const colour = vlan === 10 ? 'bg-office' : 'bg-guest-fill'
        const strand = { left: place.left, width: place.width, top: laneY(vlan) - 3 }
        return stand.trunk[vlan] ? (
          <span key={vlan} aria-hidden className={cx('absolute h-1.5', colour)} style={strand} />
        ) : (
          <span key={vlan} aria-hidden className="absolute flex h-1.5 items-center justify-between" style={strand}>
            <span className={cx('h-1.5 w-7', colour)} />
            <X className="size-5 text-bad" strokeWidth={3} />
            <span className="h-0 flex-1 border-t-2 border-dashed border-steel" />
            <X className="size-5 text-bad" strokeWidth={3} />
            <span className={cx('h-1.5 w-7', colour)} />
          </span>
        )
      })}
      <p className="absolute text-center text-sm text-ink-2" style={{ left: place.left, width: place.width, top: place.top + SCENE.tubeHeight + 6 }}>
        один настоящий кабель, внутри два виртуальных провода
      </p>
    </>
  )
}
