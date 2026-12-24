import { useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, CirclePause, LoaderCircle, Split, User, Users, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { COPIES, shareOfNew, type Copy, type Frame, type Version, type Visit } from './logic'
import { VERSION } from './texts'

const GAP = 6
const LABEL = 22
const CELL = 48
interface Point {
  x: number
  y: number
}

/** Где что стоит. На узком экране вход в магазин лежит над копиями, на широком - слева от них. */
function layout(width: number) {
  const wide = width >= 620
  const left = wide ? 236 : 0
  const top = wide ? 0 : 66
  const size = (width - left + GAP) / COPIES - GAP
  const row: Record<Version, number> = { old: top, new: top + LABEL + CELL + 10 }
  const height = row.new + LABEL + CELL
  const middle = wide ? height / 2 - 14 : 19
  const box = (version: Version, slot: number) => ({ left: left + slot * (size + GAP), top: row[version] + LABEL, width: size, height: CELL })
  return {
    wide,
    left,
    row,
    height,
    from: { x: 40, y: middle } as Point,
    hub: { x: wide ? 156 : width / 2 + 40, y: middle } as Point,
    box,
    center: (version: Version, slot: number): Point => ({ x: left + slot * (size + GAP) + size / 2, y: row[version] + LABEL + CELL / 2 }),
  }
}
type Layout = ReturnType<typeof layout>

function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const read = () => setWidth(node.clientWidth || fallback)
    read()
    const observer = new ResizeObserver(read)
    observer.observe(node)
    return () => observer.disconnect()
  }, [fallback])
  return [ref, width] as const
}

/** Как выглядит копия: цвет api, светлый у старой версии и густой у новой. */
function look({ version, state, open }: Copy): { word: string; icon: LucideIcon; className: string } {
  if (state === 'crashed') return { word: 'упала', icon: X, className: 'border-bad bg-bad-soft text-bad' }
  if (state === 'waking') return { word: 'встаёт', icon: LoaderCircle, className: 'border-dashed border-ink-3 bg-paper text-ink-2' }
  if (!open) return { word: 'наготове', icon: CirclePause, className: 'border-dashed border-lan bg-paper text-lan' }
  return { word: 'работает', icon: Check, className: version === 'new' ? 'border-lan bg-lan text-white' : 'border-lan bg-lan-soft text-lan' }
}

/** Магазин изнутри: покупатели, балансировщик и копии двух версий. tick - сколько миллисекунд идёт одна учебная секунда, live - выкатка началась. */
export function Scene({ frames, second, check, tick, playing, live }: { frames: Frame[]; second: number; check: boolean; tick: number; playing: boolean; live: boolean }) {
  const [ref, width] = useWidth(860)
  const calm = useReducedMotion()
  const frame = frames[second]!
  const share = shareOfNew(frame)
  const place = layout(width ?? 860)
  const { wide, left, row, height, from, hub } = place
  const rows = [
    { version: 'old', title: `Старая ${VERSION.old}`, share: 1 - share },
    { version: 'new', title: `Новая ${VERSION.new}`, share },
  ] as const
  const served = frame.copies.some((copy) => copy.open)

  return (
    <div ref={ref} role="group" aria-label="Копии магазина" className="relative overflow-x-clip" style={{ height }}>
      {width !== null && (
        <>
          <svg aria-hidden className="absolute inset-0 size-full overflow-visible" fill="none" strokeLinecap="round">
            <path d={`M${from.x + 22} ${from.y}H${hub.x - 22}`} className="stroke-wan/30" strokeWidth={8} />
            {wide &&
              rows.map(({ version, share: part }) => {
                const y = row[version] + LABEL + CELL / 2
                const flows = served && part > 0
                return <path key={version} d={`M${hub.x + 22} ${hub.y}C${hub.x + 46} ${hub.y} ${left - 34} ${y} ${left - 8} ${y}`} className="stroke-wan/30 transition-[stroke-width,opacity] duration-300 motion-reduce:transition-none" style={{ strokeWidth: flows ? 3 + part * 11 : 1, opacity: flows ? 1 : 0 }} />
              })}
          </svg>
          <Spot at={from} wide={wide} icon={Users} title="Покупатели" note="5 в секунду" className="rounded-full bg-wan-soft text-wan" />
          <Spot at={hub} wide={wide} icon={Split} title="Балансировщик" note={check ? 'спрашивает копии' : 'шлёт не глядя'} className="rounded-lg bg-office-soft text-office" />

          {rows.map(({ version, title, share: part }) => (
            <div key={version}>
              <p className="absolute right-0 flex justify-between gap-2 text-[14px] leading-5" style={{ top: row[version], left }}>
                <b className="font-semibold">{title}</b>
                <span className="text-ink-2 tabular-nums">{served && part > 0 ? `сюда идут ${Math.round(part * 100)} % людей` : 'людей не шлют'}</span>
              </p>
              {Array.from({ length: COPIES }, (_, slot) => (
                <span key={slot} aria-hidden className="absolute rounded-lg border border-dashed border-line" style={place.box(version, slot)} />
              ))}
            </div>
          ))}

          <ul aria-label="Копии">
            <AnimatePresence initial={false}>
              {frame.copies.map((copy) => {
                const { word, icon: Icon, className } = look(copy)
                return (
                  <motion.li
                    key={copy.id}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    transition={{ duration: 0.18 }}
                    className={cx('absolute flex flex-col items-center justify-center rounded-lg border-2 text-[13px] leading-[18px] font-medium transition-colors duration-200', className)}
                    style={place.box(copy.version, copy.slot)}
                  >
                    <span className="flex items-center gap-1">
                      {/* На широком экране у рабочей копии хватает слова: со значком оно в клетку не входит. */}
                      {(!wide || copy.state !== 'ready') && <Icon aria-hidden className={cx('size-3.5', copy.state === 'waking' && 'animate-spin motion-reduce:animate-none')} strokeWidth={2.6} />}
                      <span className={cx(!wide && 'sr-only')}>{word}</span>
                    </span>
                    {live && (
                      <span className="flex items-center gap-0.5 tabular-nums">
                        <User aria-hidden className={cx('size-3', !wide && 'hidden')} />
                        {copy.served}
                        <span className="sr-only"> покупателей</span>
                      </span>
                    )}
                  </motion.li>
                )
              })}
            </AnimatePresence>
          </ul>
          {playing && !calm && frames.slice(Math.max(0, second - 1), second + 1).flatMap((item) => item.visits.map((visit, at) => <Walker key={visit.who} visit={visit} copy={item.copies.find((copy) => copy.id === visit.copy)} place={place} delay={(at / item.visits.length) * tick} flight={Math.min(650, tick * 0.9)} />))}
        </>
      )}
    </div>
  )
}

function Spot({ at, wide, icon: Icon, title, note, className }: { at: Point; wide: boolean; icon: LucideIcon; title: string; note: string; className: string }) {
  return (
    <div className={cx('absolute flex -translate-x-1/2 flex-col items-center text-center text-[13px] leading-[17px]', wide ? 'gap-2' : 'gap-1')} style={{ left: at.x, top: at.y - (wide ? 20 : 18) }}>
      <span className={cx('grid shrink-0 place-items-center', wide ? 'size-10' : 'size-9', className)}>
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="whitespace-nowrap">
        <b className="block font-semibold">{title}</b>
        {wide && <span className="block text-ink-2">{note}</span>}
      </span>
    </div>
  )
}

/** Один покупатель: от входа через балансировщик к своей копии. Не ответили - на месте встречи красный крест. */
function Walker({ visit, copy, place, delay, flight }: { visit: Visit; copy: Copy | undefined; place: Layout; delay: number; flight: number }) {
  const end = copy ? place.center(copy.version, copy.slot) : place.hub
  const path = [place.from, place.hub, end, end]
  const timing = { duration: flight / 1000, delay: delay / 1000, times: [0, 0.35, 0.8, 1], ease: 'linear' as const }
  return (
    <motion.span aria-hidden className="pointer-events-none absolute top-0 left-0 z-10 -mt-2 -ml-2 grid size-4 place-items-center" initial={{ x: path[0]!.x, y: path[0]!.y }} animate={{ x: path.map((point) => point.x), y: path.map((point) => point.y) }} transition={timing}>
      <motion.span className="absolute size-2.5 rounded-full bg-wan ring-2 ring-paper" initial={{ opacity: 0 }} animate={{ opacity: [1, 1, 1, 0] }} transition={timing} />
      {!visit.ok && (
        <motion.span className="absolute grid size-4.5 place-items-center rounded-full bg-bad text-white" initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: [0, 0, 1, 0], scale: [0.4, 0.4, 1.2, 1] }} transition={timing}>
          <X className="size-3" strokeWidth={3.5} />
        </motion.span>
      )}
    </motion.span>
  )
}
