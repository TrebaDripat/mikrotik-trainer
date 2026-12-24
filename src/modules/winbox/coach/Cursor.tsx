import { useState } from 'react'
import { motion } from 'framer-motion'
import { MousePointer2 } from 'lucide-react'
import { TRAVEL } from './demo'
import type { Scene } from './scene'
import type { Demo } from './state'

interface Point {
  x: number
  y: number
}

/** Куда едет курсор: к цели, а при перетаскивании сначала к своей строке, потом к линии. */
function goalOf(demo: Demo, scene: Scene | null): Point | null {
  if (demo.phase === 'done' || !scene?.ring) return null
  const box = demo.phase === 'travel' ? scene.ring : (scene.dropLine ?? scene.ring)
  return { x: box.x + Math.min(box.w / 2, 120), y: box.y + box.h / 2 }
}

/** Курсор кнопки «Показать». Если в системе выключена анимация, он просто появляется на месте. */
export function Cursor({ demo, scene }: { demo: Demo; scene: Scene | null }) {
  const goal = goalOf(demo, scene)
  // После щелчка подсветка сразу уходит к следующей цели, а курсор ещё немного стоит там, где щёлкнул.
  const [spot, setSpot] = useState(goal)
  if (goal && (goal.x !== spot?.x || goal.y !== spot.y)) setSpot(goal)
  if (!spot) return null
  const start = !scene ? spot : demo.from ? { x: demo.from.x - scene.origin.x, y: demo.from.y - scene.origin.y } : { x: scene.bounds.w, y: scene.bounds.h / 2 }
  return (
    <motion.div
      data-coach="cursor"
      className="absolute top-0 left-0"
      initial={{ ...start, opacity: 1 }}
      animate={{ ...spot, opacity: demo.phase === 'done' ? 0 : 1 }}
      transition={{ duration: TRAVEL / 1000, ease: 'easeInOut', opacity: { duration: 0.35 } }}
    >
      {demo.phase === 'press' && (
        <motion.span
          className="absolute -top-4 -left-4 size-8 rounded-full border-[3px] border-tape bg-tape/40"
          initial={{ scale: 0.3, opacity: 1 }}
          animate={{ scale: 1.5, opacity: 0 }}
          transition={{ duration: 0.3 }}
        />
      )}
      <MousePointer2 className="-mt-1 -ml-1 size-7 fill-white stroke-ink drop-shadow-[0_2px_3px_rgb(23_35_43/0.5)]" strokeWidth={1.75} />
    </motion.div>
  )
}
