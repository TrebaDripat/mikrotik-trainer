import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Cctv, Cloud, Laptop, Network, Plug, Printer, RotateCcw, Router, Smartphone, Box, Unplug, Wifi, WifiOff, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { AddressChip, Button } from '@/shared/ui'
import { LINKS, nodeById, NODES, officeState, type NodeId } from './logic'

/** Место на схеме в процентах и значок. */
const PLACE: Record<NodeId, { x: number; y: number; icon: LucideIcon }> = {
  internet: { x: 12, y: 14, icon: Cloud },
  ont: { x: 40, y: 14, icon: Box },
  router: { x: 70, y: 14, icon: Router },
  switch: { x: 32, y: 48, icon: Network },
  ap: { x: 80, y: 48, icon: Wifi },
  laptop: { x: 11, y: 84, icon: Laptop },
  printer: { x: 30.5, y: 84, icon: Printer },
  camera: { x: 50, y: 84, icon: Cctv },
  phone: { x: 70, y: 84, icon: Smartphone },
  guest: { x: 90, y: 84, icon: Smartphone },
}

const list = (ids: NodeId[]) => ids.map((id) => nodeById(id).inText).join(', ')

function told(removed: NodeId[]): string {
  if (removed.length === 0) return 'Всё на месте: интернет есть у всех, ноутбук видит принтер и камеру. Гость соседей не видит, так и задумано.'
  const states = officeState(removed)
  const offline = states.filter((state) => !state.internet).map((state) => state.id)
  const alone = states.filter((state) => state.id !== 'guest' && state.neighbours.length === 0).map((state) => state.id)
  if (offline.length === 0) return `Интернет есть у всех остальных. Пропало только само устройство: ${list(removed)}.`
  const net = offline.length === states.length ? 'Без интернета остались все.' : `Без интернета: ${list(offline)}. У остальных он есть.`
  if (alone.length === 0) return `${net} Но соседи друг друга видят: ноутбук по-прежнему печатает, картинка с камеры в офисе идёт.`
  return `${net} Без соседей тоже: ${list(alone)}.`
}

/** Схема офиса: щёлкни по коробке, узнай, что это, и вынь её. */
export default function OfficeMap() {
  const still = useReducedMotion()
  const [chosen, setChosen] = useState<NodeId>('router')
  const [removed, setRemoved] = useState<NodeId[]>([])
  const states = officeState(removed)
  const node = nodeById(chosen)
  const out = removed.includes(chosen)
  const toggle = () => setRemoved(out ? removed.filter((id) => id !== chosen) : [...removed, chosen])

  return (
    <div className="space-y-4">
      <div className="grid gap-5 min-[720px]:grid-cols-[minmax(0,1fr)_250px]">
        <div className="relative h-[300px]">
          <svg aria-hidden className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            {LINKS.map(({ from, to, radio }) => {
              const dead = removed.includes(from) || removed.includes(to)
              const wan = to === 'ont' || to === 'router'
              return (
                <line
                  key={from + to}
                  x1={PLACE[from].x}
                  y1={PLACE[from].y}
                  x2={PLACE[to].x}
                  y2={PLACE[to].y}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth={dead ? 2 : 4}
                  strokeDasharray={radio ? '2 7' : undefined}
                  strokeLinecap="round"
                  className={cx('transition-colors duration-200', dead ? 'stroke-line' : wan ? 'stroke-wan' : to === 'guest' ? 'stroke-guest' : 'stroke-lan')}
                />
              )
            })}
          </svg>
          {NODES.map(({ id, name, end }) => {
            const { x, y, icon: Icon } = PLACE[id]
            const gone = removed.includes(id)
            const online = states.find((state) => state.id === id)?.internet
            return (
              <button
                key={id}
                type="button"
                aria-pressed={chosen === id}
                onClick={() => setChosen(id)}
                style={{ left: `${x}%`, top: `${y}%` }}
                className="absolute grid -translate-x-1/2 -translate-y-1/2 justify-items-center rounded-lg"
              >
                <motion.span
                  animate={{ y: gone ? -6 : 0, opacity: gone ? 0.55 : 1 }}
                  transition={{ duration: still ? 0 : 0.2 }}
                  className={cx('relative grid size-12 place-items-center rounded-lg border bg-paper', gone && 'border-dashed', chosen === id ? 'border-2 border-ink' : 'border-ink-3')}
                >
                  <Icon aria-hidden className="size-6" strokeWidth={1.75} />
                  {end && !gone && !online && (
                    <span className="absolute -top-2 -right-2 grid size-5 place-items-center rounded-full bg-bad text-white">
                      <WifiOff aria-hidden className="size-3" />
                    </span>
                  )}
                </motion.span>
                <span className={cx('mt-0.5 rounded bg-paper px-1 text-[13px] leading-tight font-medium whitespace-nowrap', gone && 'text-ink-3 line-through')}>{name}</span>
                <span className="sr-only">{gone ? ', вынуто' : end ? (online ? ', интернет есть' : ', без интернета') : ''}</span>
              </button>
            )
          })}
        </div>

        <section aria-label="Выбранное устройство" className="space-y-2">
          <h4 className="text-[17px] font-semibold">{node.name}</h4>
          <p className="text-[15px]">{node.what}</p>
          <p className="text-[15px]">{node.does}</p>
          {node.addresses.length > 0 && (
            <ul className="space-y-1 text-[15px]">
              {node.addresses.map(({ label, ip }) => (
                <li key={ip}>
                  <span className="text-ink-2">{label}</span> <AddressChip ip={ip} />
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button look="primary" onClick={toggle}>
              {out ? <Plug aria-hidden className="size-4" /> : <Unplug aria-hidden className="size-4" />}
              {out ? 'Вернуть в сеть' : 'Вынуть из сети'}
            </Button>
            {removed.length > (out ? 1 : 0) && (
              <Button look="ghost" onClick={() => setRemoved([])}>
                <RotateCcw aria-hidden className="size-4" />
                Вернуть всё
              </Button>
            )}
          </div>
        </section>
      </div>
      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {told(removed)}
      </p>
    </div>
  )
}
