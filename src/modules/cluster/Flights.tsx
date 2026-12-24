import { useEffect, useRef, useState, type RefObject } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { Cluster, KubeVisit } from '@/core/cluster'
import { AnswerChip } from './marks'
import { ask } from './requests'

interface Point {
  x: number
  y: number
}
interface Flight {
  id: number
  visit: KubeVisit
  points: Point[]
}

/** Дорога запроса по картинке: покупатели, вход, Service, под. Обрывается там, где запрос остановился. */
function route(scene: HTMLElement, visit: KubeVisit): Point[] {
  const box = scene.getBoundingClientRect()
  const spot = (name: string) => scene.querySelector(`[data-spot="${name}"]`)?.getBoundingClientRect()
  const centre = (rect: DOMRect | undefined): Point[] => (rect ? [{ x: rect.left - box.left + rect.width / 2, y: rect.top - box.top + rect.height / 2 }] : [])
  const start = [...centre(spot('people')), ...centre(spot('door'))]
  if (visit.stop === 'ingress') return start
  const bar = spot('service')
  const pod = visit.pod ? spot(`pod:${visit.pod}`) : undefined
  if (!pod || !bar) return [...start, ...centre(bar)]
  // По шине Service запрос доезжает до столбца своего пода и спускается в него.
  const x = pod.left - box.left + Math.min(pod.width / 2, 120)
  return [...start, { x, y: bar.top - box.top + bar.height / 2 }, { x, y: pod.top - box.top + pod.height / 2 }]
}

const FLY = 0.62

function Letter({ flight, onLand, onGone }: { flight: Flight; onLand: () => void; onGone: () => void }) {
  const [landed, setLanded] = useState(false)
  const { points, visit } = flight
  const end = points.at(-1)!
  if (landed)
    return (
      <motion.span className="absolute top-0 left-0" style={{ x: end.x, y: end.y }} initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ delay: 0.35, duration: 0.25 }} onAnimationComplete={onGone}>
        <AnswerChip status={visit.status} className="-translate-1/2 shadow-panel" />
      </motion.span>
    )
  return (
    <motion.span
      className="absolute top-0 left-0"
      initial={{ x: points[0]!.x, y: points[0]!.y }}
      animate={{ x: points.map((point) => point.x), y: points.map((point) => point.y) }}
      transition={{ duration: FLY, ease: 'linear' }}
      onAnimationComplete={() => {
        setLanded(true)
        onLand()
      }}
    >
      <span className="block size-3 -translate-1/2 rounded-full border-2 border-paper bg-wan" />
    </motion.span>
  )
}

/** Запросы покупателей. Чем больше нагрузка, тем чаще летят, но не чаще, чем успевает глаз. */
export function Flights({ scene, cluster, running, onAnswer }: { scene: RefObject<HTMLElement | null>; cluster: Cluster; running: boolean; onAnswer: (visit: KubeVisit) => void }) {
  const still = useReducedMotion()
  const [flights, setFlights] = useState<Flight[]>([])
  const latest = useRef({ cluster, onAnswer })
  useEffect(() => {
    latest.current = { cluster, onAnswer }
  })
  const turn = useRef(0)
  const gap = cluster.load > 0 ? Math.max(260, 820 - cluster.load * 2) : null

  useEffect(() => {
    if (!running || gap === null) return
    const timer = setInterval(() => {
      if (document.hidden || !scene.current) return
      const id = turn.current++
      const visit = ask(latest.current.cluster, id)
      const points = still ? [] : route(scene.current, visit)
      if (points.length < 2) return latest.current.onAnswer(visit)
      setFlights((now) => [...now.slice(-9), { id, visit, points }])
    }, gap)
    return () => clearInterval(timer)
  }, [running, gap, still, scene])

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-10">
      {flights.map((flight) => (
        <Letter key={flight.id} flight={flight} onLand={() => latest.current.onAnswer(flight.visit)} onGone={() => setFlights((now) => now.filter((item) => item.id !== flight.id))} />
      ))}
    </div>
  )
}
