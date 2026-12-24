import { useState, type ReactNode } from 'react'
import { motion, useReducedMotion, type Easing } from 'framer-motion'
import type { Step } from '../scenarios/types'
import { pathTimes, type Box, type Point } from './geometry'

/** Что в какой момент шага происходит, секунды от его начала. */
export interface Beats {
  start: number
  fly: number
  landed: number
  relabel: number
  write: number
}

export function beatsOf(step: Step, length: number, fresh: boolean): Beats {
  const moves = step.path.length > 1
  // Новой посылке нужно мгновение, чтобы её заметили у отправителя. Та же посылка трогается сразу.
  const start = fresh ? 0.35 : 0.15
  const fly = moves ? Math.min(1.1, Math.max(0.7, length / 420)) : 0
  const landed = start + fly
  // Сначала нашёл строчку в тетради, потом клеит. А новую строчку пишет, когда наклеил.
  const looksFirst = step.page.mark === 'found' || step.page.mark === 'matched'
  const relabel = looksFirst ? 0.9 : 0.4
  const write = moves ? (step.path[0] === 'router' ? 0.05 : landed) : looksFirst ? 0.25 : relabel + 0.8
  return { start, fly, landed, relabel, write }
}

/**
 * Полёт до стоянки. Место стоянки задаёт обычная вёрстка, а анимация только подводит к нему:
 * изменился размер окна - посылка стоит где надо и не летит заново.
 */
export function Flight({ points, size, beats, fresh, children }: { points: Point[]; size: Pick<Box, 'w' | 'h'>; beats: Beats; fresh: boolean; children: ReactNode }) {
  const end = points.at(-1)!
  const [track] = useState(() => ({ x: points.map((point) => point.x - end.x), y: points.map((point) => point.y - end.y), times: pathTimes(points) }))
  const legs = track.x.length - 1
  const ease: Easing[] = Array.from({ length: Math.max(legs, 1) }, (_, leg) => (legs <= 1 ? 'easeInOut' : leg === 0 ? 'easeIn' : leg === legs - 1 ? 'easeOut' : 'linear'))
  const move = { delay: beats.start, duration: beats.fly, times: track.times, ease }
  return (
    <motion.div
      className="absolute grid place-content-center"
      style={{ left: end.x - size.w / 2, top: end.y - size.h / 2, width: size.w, height: size.h }}
      initial={{ x: track.x[0], y: track.y[0], opacity: fresh ? 0 : 1 }}
      animate={legs > 0 ? { x: track.x, y: track.y, opacity: 1 } : { opacity: 1 }}
      transition={{ x: move, y: move, opacity: { duration: 0.2 } }}
    >
      {children}
    </motion.div>
  )
}

/** Крик расходится кругами от того, кто кричит, и обрывается у стенки роутера: дальше своей сети его не слышно. */
export function Shout({ from, wall }: { from: Point; wall: number }) {
  if (useReducedMotion()) return null
  const size = 420
  return (
    <div aria-hidden className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: wall }}>
      {[0, 0.25, 0.5].map((delay) => (
        <motion.span
          key={delay}
          className="absolute rounded-full border-4 border-lan"
          style={{ left: Math.min(from.x, wall) - size / 2, top: from.y - size / 2, width: size, height: size }}
          initial={{ scale: 0.1, opacity: 0.8 }}
          animate={{ scale: 1, opacity: 0 }}
          transition={{ delay, duration: 1, ease: 'easeOut' }}
        />
      ))}
    </div>
  )
}
