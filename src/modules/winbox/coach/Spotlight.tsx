import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { cx } from '@/shared/cx'
import { useApp } from '@/store'
import { Cursor } from './Cursor'
import { bringIntoView, readScene, sameScene, type Scene } from './scene'
import type { Box } from './place'
import { useQuestNow } from './quest-now'
import { useCoach } from './state'
import { Tag } from './Tag'

/** Столько ученик ничего не трогает, прежде чем тренер сам вернёт спрятанную цель на экран. */
const IDLE = 3000
/** Сколько рамка едет к новой цели, мс. Столько же стоит в классах duration. */
const MOVE = 200
/** Рамка стоит вплотную: соседние строки списка и заголовки колонок должны читаться. */
const PAD = 1
/** На столько пикселей во все стороны расходится волна от рамки. */
const WAVE = 10

const at = ({ x, y, w, h }: Box) => ({ transform: `translate(${x - PAD}px, ${y - PAD}px)`, width: w + PAD * 2, height: h + PAD * 2 })

/**
 * Подсветка поверх макета: затемнение с окном вокруг цели и бирка «Нажми сюда».
 * Ставится последним ребёнком контейнера макета (position: relative, data-wb-root), щелчки пропускает насквозь.
 */
export function Spotlight() {
  const now = useQuestNow()
  const commenting = useApp((s) => s.commentFor !== null)
  const demo = useCoach((s) => s.demo)
  const still = useReducedMotion()
  const layer = useRef<HTMLDivElement>(null)
  // moving: цель сменилась, рамка переезжает плавно. Когда ученик тащит окно, она обязана идти след в след.
  const [{ scene, moving }, setView] = useState<{ scene: Scene | null; moving: boolean }>({ scene: null, moving: false })
  const touchedAt = useRef(0)
  const helped = useRef({ address: '', again: false })
  const shown = useRef<Scene | null>(null)
  const movingUntil = useRef(0)

  useEffect(() => {
    const root = layer.current?.closest<HTMLElement>('[data-wb-root]')
    if (!root) return
    const touch = () => {
      touchedAt.current = performance.now()
    }
    const events = ['pointerdown', 'keydown', 'wheel'] as const
    for (const name of events) root.addEventListener(name, touch, { capture: true, passive: true })
    return () => {
      for (const name of events) root.removeEventListener(name, touch, { capture: true })
    }
  }, [])

  useLayoutEffect(() => {
    const show = (next: Scene | null) => {
      const last = shown.current
      if (sameScene(last, next)) return
      if (last && next && last.address !== next.address) movingUntil.current = performance.now() + MOVE
      shown.current = next
      // Новое окно в первые кадры ещё ищет себе место: от этого переезд рамки не обрывается.
      setView({ scene: next, moving: performance.now() < movingUntil.current })
    }
    const self = layer.current
    const root = self?.closest<HTMLElement>('[data-wb-root]')
    if (!self || !root || !now || commenting) return show(null)

    /** Новую спрятанную цель показываем сразу. Если ученик закрыл её сам, не спорим: возвращаем один раз и только когда он замер. */
    const needsHelp = ({ address, trouble }: Scene): boolean => {
      const memo = helped.current
      const fresh = memo.address !== address
      if (fresh) helped.current = { address, again: false }
      if (!trouble) return false
      if (fresh || demo?.phase === 'travel') return true
      if (memo.again || performance.now() - touchedAt.current < IDLE) return false
      memo.again = true
      return true
    }

    const check = () => {
      let next = readScene(root, self, now)
      if (next && needsHelp(next)) {
        bringIntoView(root, next.address, now.snapshot.windows)
        next = readScene(root, self, now)
      }
      show(next)
    }
    // Окна двигают, списки крутят, панель тянут: проще каждый кадр сверить положение, чем ловить все эти события.
    let frame = 0
    const everyFrame = () => {
      check()
      frame = requestAnimationFrame(everyFrame)
    }
    everyFrame()
    // Раскрытый список - дело самого поля, хранилище о нём не знает. Зато видно, что в макете появились элементы.
    const appeared = new MutationObserver(check)
    appeared.observe(root, { childList: true, subtree: true })
    return () => {
      cancelAnimationFrame(frame)
      appeared.disconnect()
    }
  }, [now, commenting, demo])

  const glide = moving && 'motion-safe:transition-[transform,width,height] motion-safe:duration-200'
  return (
    <div ref={layer} aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {scene?.hole && scene.ring && (
        <>
          <div className={cx('absolute top-0 left-0 rounded-[3px] shadow-[0_0_0_9999px_rgb(23_35_43/0.35)]', glide)} style={at(scene.hole)} />
          <div data-coach="frame" data-target={scene.address} className={cx('absolute top-0 left-0 rounded-[3px] shadow-[0_0_0_3px_var(--color-tape),0_0_0_4px_var(--color-ink)]', glide)} style={at(scene.ring)}>
            {!still && (
              <motion.span
                key={scene.address}
                className="absolute -inset-0.5 rounded-[4px] border-2 border-tape"
                initial={{ opacity: 1, scaleX: 1, scaleY: 1 }}
                animate={{ opacity: 0, scaleX: 1 + (WAVE * 2) / scene.ring.w, scaleY: 1 + (WAVE * 2) / scene.ring.h }}
                transition={{ duration: 1.1, repeat: Infinity, repeatDelay: 0.4, ease: 'easeOut' }}
              />
            )}
          </div>
          {scene.dropLine && <div className="absolute top-0 left-0 rounded-full bg-tape shadow-[0_0_0_1px_var(--color-ink)]" style={at(scene.dropLine)} />}
          <Tag scene={scene} moving={moving} />
        </>
      )}
      {demo && <Cursor demo={demo} scene={scene} />}
    </div>
  )
}
