import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Minus, Plus, RotateCcw, Smartphone, Wifi } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button } from '@/shared/ui'
import { best, clamp, grade, GRADE, LOSS, ROOMS, SIZE, WALLS, wallsBetween, type Grade, type Material, type Point } from './logic'

const START: Point = { x: 1, y: 1 }
const SECOND: Point = { x: 9, y: 5 }
const STEP = 0.5

const FILL: Record<Grade, string> = { great: 'fill-lan/45', good: 'fill-lan/22', weak: 'fill-guest-fill/20', bad: 'fill-bad/20' }
const TEXT: Record<Grade, string> = { great: 'text-ok', good: 'text-ok', weak: 'text-guest', bad: 'text-bad' }
const WALL: Record<Material, string> = { drywall: 'stroke-ink-3 stroke-[0.1]', brick: 'stroke-guest stroke-[0.2]', concrete: 'stroke-ink stroke-[0.34]' }
const ARROWS: Record<string, Point> = { ArrowLeft: { x: -STEP, y: 0 }, ArrowRight: { x: STEP, y: 0 }, ArrowUp: { x: 0, y: -STEP }, ArrowDown: { x: 0, y: STEP } }

/** Клетки раскраски, полметра каждая. */
const CELLS: Point[] = Array.from({ length: SIZE.w * SIZE.h * 4 }, (_, index) => ({ x: (index % (SIZE.w * 2)) / 2, y: Math.floor(index / (SIZE.w * 2)) / 2 }))

const place = ({ x, y }: Point) => ({ left: `${(x / SIZE.w) * 100}%`, top: `${(y / SIZE.h) * 100}%` })
const minus = (dbm: number) => `−${Math.abs(dbm)}`

/** План офиса: точку доступа двигают, а в комнатах меняется уровень сигнала. */
export default function WifiWalls() {
  const plan = useRef<HTMLDivElement>(null)
  const [aps, setAps] = useState<Point[]>([START])
  const [active, setActive] = useState(0)

  const put = (index: number, point: Point) => setAps((now) => now.map((ap, number) => (number === index ? clamp(point) : ap)))
  const under = (event: { clientX: number; clientY: number }): Point => {
    const box = plan.current!.getBoundingClientRect()
    return { x: ((event.clientX - box.left) / box.width) * SIZE.w, y: ((event.clientY - box.top) / box.height) * SIZE.h }
  }
  const grab = (index: number) => (event: PointerEvent<HTMLButtonElement>) => {
    setActive(index)
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const drag = (index: number) => (event: PointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) put(index, under(event))
  }
  const press = (index: number) => (event: KeyboardEvent) => {
    const by = ARROWS[event.key]
    if (!by) return
    event.preventDefault()
    setActive(index)
    put(index, { x: aps[index]!.x + by.x, y: aps[index]!.y + by.y })
  }
  const toggleSecond = () => {
    setAps(aps.length === 1 ? [aps[0]!, SECOND] : [aps[0]!])
    setActive(aps.length === 1 ? 1 : 0)
  }

  const rooms = ROOMS.map((room) => {
    const { index, dbm } = best(aps, room.at)
    return { ...room, index, dbm, grade: grade(dbm), walls: wallsBetween(aps[index]!, room.at) }
  })
  const worst = rooms.reduce((low, room) => (room.dbm < low.dbm ? room : low))
  const enough = worst.dbm >= -67

  return (
    <div className="space-y-4">
      <div className="grid gap-5 min-[720px]:grid-cols-[minmax(0,1fr)_240px]">
        <div>
          <div ref={plan} role="presentation" onClick={(event) => put(active, under(event))} className="relative cursor-crosshair overflow-hidden rounded-md border-2 border-ink" style={{ aspectRatio: `${SIZE.w} / ${SIZE.h}` }}>
            <svg aria-hidden viewBox={`0 0 ${SIZE.w} ${SIZE.h}`} className="absolute inset-0 size-full" shapeRendering="crispEdges">
              {CELLS.map((cell) => (
                <rect key={`${cell.x}:${cell.y}`} x={cell.x} y={cell.y} width={0.5} height={0.5} className={FILL[grade(best(aps, { x: cell.x + 0.25, y: cell.y + 0.25 }).dbm)]} />
              ))}
              {WALLS.map((wall) => (
                <line key={wall.material} x1={wall.a.x} y1={wall.a.y} x2={wall.b.x} y2={wall.b.y} className={WALL[wall.material]} />
              ))}
            </svg>
            {rooms.map((room) => (
              <span key={room.id} className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-[13px] leading-tight font-medium" style={place(room.at)}>
                <Smartphone aria-hidden className="size-5" />
                <span className="rounded bg-paper/85 px-1 tabular-nums">{minus(room.dbm)}</span>
              </span>
            ))}
            {aps.map((ap, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Точка доступа ${index + 1}. Двигай стрелками`}
                onPointerDown={grab(index)}
                onPointerMove={drag(index)}
                onKeyDown={press(index)}
                onClick={(event) => event.stopPropagation()}
                className={cx('absolute grid size-10 -translate-1/2 cursor-grab touch-none place-items-center rounded-full border-2 border-ink active:cursor-grabbing', index === active ? 'bg-tape' : 'bg-paper')}
                style={place(ap)}
              >
                <Wifi aria-hidden className="size-5" />
              </button>
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-2">
            {WALLS.map(({ material }) => (
              <li key={material} className="flex items-center gap-1.5">
                <svg aria-hidden viewBox="0 0 1 0.5" className="h-2.5 w-5">
                  <line x1={0} y1={0.25} x2={1} y2={0.25} className={WALL[material]} />
                </svg>
                {LOSS[material].name}, минус {LOSS[material].db} дБ
              </li>
            ))}
          </ul>
        </div>

        <div>
          <ul className="divide-y divide-line border-y border-line">
            {rooms.map((room) => (
              <li key={room.id} className="py-2">
                <p className="flex items-baseline justify-between gap-3 text-[15px]">
                  <span className="font-medium">{room.name}</span>
                  <span className={cx('font-semibold whitespace-nowrap tabular-nums', TEXT[room.grade])}>{minus(room.dbm)} dBm</span>
                </p>
                <p className="text-[13px] leading-snug text-ink-2">
                  {GRADE[room.grade]}
                  {aps.length > 1 && `, точка ${room.index + 1}`}
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" className="min-h-9" onClick={toggleSecond}>
              {aps.length === 1 ? <Plus aria-hidden className="size-4" /> : <Minus aria-hidden className="size-4" />}
              {aps.length === 1 ? 'Вторая точка' : 'Убрать вторую'}
            </Button>
            <Button size="sm" look="ghost" className="min-h-9" onClick={() => { setAps([START]); setActive(0) }}>
              <RotateCcw aria-hidden className="size-4" />
              В угол
            </Button>
          </div>
        </div>
      </div>

      <p role="status" className="min-h-[3em] max-w-[68ch] text-[16px]">
        {enough
          ? `Хватает всем: хуже всего у места «${worst.name.toLowerCase()}», и там ${minus(worst.dbm)} dBm. ${aps.length === 1 ? 'Одна точка в верном месте заменила две в неверных.' : 'А получится ли так же с одной?'}`
          : `Хуже всего: ${worst.name.toLowerCase()}, ${minus(worst.dbm)} dBm. ${worst.walls.length > 0 ? `На прямой от точки стоит ${worst.walls.map((item) => LOSS[item].name).join(' и ')}.` : 'Стен на пути нет, но далеко.'} Передвинь точку: мышью, щелчком по плану или стрелками.`}
      </p>
      <p className="text-[13px] text-ink-2">Модель упрощённая: только расстояние и стены на прямой. В жизни сигнал ещё отражается, поэтому на месте меряют телефоном или ноутбуком.</p>
    </div>
  )
}
