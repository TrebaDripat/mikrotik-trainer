import { useState, type PointerEvent } from 'react'

/** Куда встанет строка, если отпустить кнопку сейчас: выше записи before, null - в самый низ. */
export interface DropGoal {
  id: string
  before: string | null
}

/** Меньше этого - дрожание руки при обычном щелчке, а не перетаскивание. */
const THRESHOLD = 4

/**
 * Перетаскивание строк мышкой. Строку под указателем берём из самого события, а не из координат,
 * и слушаем window: кнопку могут отпустить где угодно.
 */
export function useRowDrag(ids: string[], drop: (id: string, before: string | null) => void) {
  const [goal, setGoal] = useState<DropGoal | null>(null)

  const start = (event: PointerEvent<HTMLElement>, id: string) => {
    if (event.button !== 0) return
    const table = event.currentTarget.closest('table')
    const startY = event.clientY
    let now: DropGoal | null = null

    const move = (e: globalThis.PointerEvent) => {
      const under = e.target instanceof Element ? e.target.closest<HTMLElement>('tbody[data-record]') : null
      if (!under || !table?.contains(under)) return
      const at = ids.indexOf(under.dataset.record ?? '')
      if (at < 0 || (!now && ids[at] === id && Math.abs(e.clientY - startY) < THRESHOLD)) return
      const { top, height } = under.getBoundingClientRect()
      const before = e.clientY > top + height / 2 ? (ids[at + 1] ?? null) : ids[at]!
      if (now?.before === before) return
      now = { id, before }
      setGoal(now)
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', stop)
      setGoal(null)
    }
    const finish = () => {
      stop()
      // Отпустили на прежнем месте: лишний шаг в Undo не нужен.
      if (now && now.before !== id && now.before !== (ids[ids.indexOf(id) + 1] ?? null)) drop(id, now.before)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', stop)
  }

  return { goal, start }
}
