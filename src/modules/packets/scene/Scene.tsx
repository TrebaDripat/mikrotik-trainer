import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { animate, useReducedMotion } from 'framer-motion'
import { VolumeX } from 'lucide-react'
import { PLAN } from '@/shared/net/plan'
import { cx } from '@/shared/cx'
import { AddressChip } from '@/shared/ui'
import { changedFields, continued } from '../label'
import type { NodeId, Scenario, Step } from '../scenarios/types'
import { cableArrows, cablePath, CARD, COPY, litCables, pathLength, route, sceneGeometry, sceneScale, type CableId, type Geometry, type LitCable } from './geometry'
import { Devices } from './Devices'
import { beatsOf, Flight, Shout } from './motion'
import { CopyCard, ParcelCard } from './Parcel'
import { RouterBox } from './RouterBox'

const COLOR: Record<CableId, 'lan' | 'wan'> = { laptop: 'lan', camera: 'lan', wan: 'wan', site: 'wan', phone: 'wan' }
/** Между провайдером и сайтом не один кабель, а целый интернет: рисуем его точками, а путь посылки стрелками. */
const FAR: CableId[] = ['site', 'phone']

function Cables({ geo, lit }: { geo: Geometry; lit: LitCable[] }) {
  return (
    <svg aria-hidden width={geo.w} height={geo.h} className="absolute inset-0" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {(Object.keys(geo.cables) as CableId[]).map((id) => {
        const cable = geo.cables[id]
        const glow = lit.find((item) => item.id === id)
        const far = FAR.includes(id)
        const color = glow ? `var(--color-${COLOR[id]})` : 'var(--color-steel)'
        const [arrow, thickness, gap] = far ? ['M-4 -8 L4 0 L-4 8', 4, 17] : ['M-3 -4.5 L2 0 L-3 4.5', 2.25, 24]
        return (
          <g key={id}>
            {!(far && glow) && <path d={cablePath(cable)} stroke={color} strokeWidth={glow ? 11 : 5} strokeDasharray={far ? '1 11' : undefined} />}
            {glow && cableArrows(cable, glow.inward, gap).map((mark) => <path key={`${mark.x} ${mark.y}`} d={arrow} stroke={far ? color : 'white'} strokeWidth={thickness} transform={`translate(${mark.x} ${mark.y}) rotate(${mark.angle})`} />)}
          </g>
        )
      })}
    </svg>
  )
}

function Zones({ geo, awake, shout }: { geo: Geometry; awake: boolean; shout: boolean }) {
  return (
    <>
      <div className="absolute inset-y-0 left-0 bg-lan-soft" style={{ width: geo.w / 2 }} />
      <div className={cx('absolute inset-y-0 right-0', awake ? 'bg-wan-soft' : 'bg-sunken')} style={{ width: geo.w / 2 }} />
      <p className="absolute top-1.5 left-3.5 flex items-center gap-2 text-[15px] font-semibold text-lan">
        Локальная сеть <AddressChip ip={PLAN.lanNetwork.split('/')[0]!} mask={24} className="text-sm!" />
      </p>
      <p className="absolute top-1.5 right-3.5 text-[15px] font-semibold text-wan">Интернет</p>
      {shout && (
        <p className="absolute flex w-47 gap-2 text-[15px] leading-snug text-ink-2" style={{ left: geo.right + 24, top: geo.docks.router.y + 22 }}>
          <VolumeX aria-hidden className="mt-0.5 size-5 shrink-0 text-bad" />
          Сюда крик не доходит: роутер его не выпускает
        </p>
      )}
    </>
  )
}

function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const measure = () => setSize((old) => (old?.w === node.clientWidth && old.h === node.clientHeight ? old : { w: node.clientWidth, h: node.clientHeight }))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [ref])
  return size
}

/**
 * Сцена - чистая функция от сценария и номера шага. Всё, что движется, привязано к ключу шага:
 * с какой стороны ни приди на шаг, он проигрывается одинаково и кончается одинаково.
 */
export function Scene({ scenario, steps, index, className }: { scenario: Scenario; steps: Step[]; index: number; className?: string }) {
  const frame = useRef<HTMLDivElement>(null)
  const size = useSize(frame)
  const scale = size ? sceneScale(size.w) : 1
  const geo = useMemo(() => size && sceneGeometry(size.w / scale, size.h / scale), [size, scale])
  return (
    <div ref={frame} className={cx('overflow-x-auto overflow-y-hidden', className)}>
      {/* Ветки DHCP отличаются только получателем: MAC в ключе не даёт переиграть шаг, который не изменился. */}
      {geo && (
        <div className="overflow-hidden" style={{ width: geo.w * scale, height: geo.h * scale }}>
          <Stage key={`${scenario.id} ${steps[index]!.id} ${steps[index]!.parcel.to.mac}`} frame={frame} geo={geo} scale={scale} scenario={scenario} steps={steps} index={index} />
        </div>
      )}
    </div>
  )
}

function Stage({ frame, geo, scale, scenario, steps, index }: { frame: RefObject<HTMLDivElement | null>; geo: Geometry; scale: number; scenario: Scenario; steps: Step[]; index: number }) {
  const step = steps[index]!
  const { path } = step
  const shout = Boolean(step.shout)
  // Посылка с прошлого шага едет дальше или появилась новая.
  const fresh = step.continues === undefined || step.continues !== steps[index - 1]?.id
  const points = route(geo, path)
  const beats = beatsOf(step, pathLength(points), fresh)
  const lit = litCables(path, shout)
  useFollow(frame, geo, scale, path, beats.start, beats.fly)

  return (
    <div className="relative origin-top-left overflow-hidden" style={{ width: geo.w, height: geo.h, transform: scale === 1 ? undefined : `scale(${scale})` }}>
      <Zones geo={geo} awake={scenario.actors.includes('provider')} shout={shout} />
      <Cables geo={geo} lit={lit} />
      {shout && <Shout from={geo.docks[path[0]!]} wall={geo.left} />}
      <Devices geo={geo} steps={steps} index={index} actors={scenario.actors} landed={beats.landed} />
      <RouterBox geo={geo} steps={steps} index={index} lit={lit.map((cable) => cable.id)} writeAt={beats.write} />
      {shout && (
        <Flight points={route(geo, [path[0]!, 'camera'])} size={COPY} beats={beats} fresh={fresh}>
          <CopyCard step={step} at={beats.landed + 0.1} />
        </Flight>
      )}
      <Flight points={points} size={CARD} beats={beats} fresh={fresh}>
        <ParcelCard step={step} before={continued(steps, index)} changed={changedFields(steps, index)} relabelAt={beats.relabel} />
      </Flight>
    </div>
  )
}

/** На узком экране сцена шире рамки: рамка едет вслед за посылкой. */
function useFollow(frame: RefObject<HTMLDivElement | null>, geo: Geometry, scale: number, path: NodeId[], delay: number, duration: number) {
  const still = useReducedMotion()
  const fromX = geo.docks[path[0]!].x * scale
  const toX = geo.docks[path.at(-1)!].x * scale
  useEffect(() => {
    const box = frame.current
    if (!box || box.scrollWidth <= box.clientWidth) return
    const middle = box.clientWidth / 2
    box.scrollTo({ left: (still ? toX : fromX) - middle })
    if (still || fromX === toX) return
    const run = animate(fromX, toX, { delay, duration, ease: 'easeInOut', onUpdate: (x) => box.scrollTo({ left: x - middle }) })
    return () => run.stop()
  }, [frame, still, fromX, toX, delay, duration])
}
