import { useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { cx } from '@/shared/cx'
import { useApp } from '@/store'
import { placeTag, type Side } from './place'
import type { Scene } from './scene'

/** Стрелка - квадратик, повёрнутый углом к цели и наполовину спрятанный под биркой. */
const ARROW: Record<Side, string> = { right: '-left-1.5 -mt-1.5', left: '-right-1.5 -mt-1.5', below: '-top-1.5 -ml-1.5', above: '-bottom-1.5 -ml-1.5' }

/** Жёлтая бирка со стрелкой: одно действие и, если нужно, значение - таким, каким оно видно на экране. */
export function Tag({ scene, moving }: { scene: Scene; moving: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const nudge = useApp((s) => s.nudge)
  const { say, value, bounds } = scene
  useLayoutEffect(() => {
    if (!box.current) return
    const { offsetWidth: w, offsetHeight: h } = box.current
    setSize((last) => (last.w === w && last.h === h ? last : { w, h }))
  }, [say, value, bounds.w])

  const { side, x, y, arrow } = placeTag(scene.anchor, size, bounds, scene.order, scene.avoid)
  const upright = side === 'right' || side === 'left'
  return (
    <div
      ref={box}
      data-coach="tag"
      className={cx('absolute top-0 left-0 w-max max-w-[min(18rem,calc(100%-0.75rem))]', moving && 'motion-safe:transition-transform motion-safe:duration-200')}
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      {/* Реплика тренера «рано»: бирка коротко качается, чтобы взгляд вернулся к ней. */}
      <motion.div key={nudge?.seq ?? 0} animate={nudge ? { x: [0, -7, 7, -4, 4, 0] } : undefined} transition={{ duration: 0.4 }} className="relative">
        <span aria-hidden className={cx('absolute size-3 rotate-45 bg-tape', ARROW[side])} style={upright ? { top: arrow } : { left: arrow }} />
        <p className="relative rounded-sm bg-tape px-3 py-1.5 text-[15px] leading-snug font-semibold text-ink shadow-[0_3px_10px_rgb(23_35_43/0.35)]">
          {say}
          {value !== undefined && (
            <>
              {' '}
              <span className="rounded-xs bg-white px-1.5 py-0.5 font-wb font-normal break-words">{value}</span>
            </>
          )}
        </p>
      </motion.div>
    </div>
  )
}
