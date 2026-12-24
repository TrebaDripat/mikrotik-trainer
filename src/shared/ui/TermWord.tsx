import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight } from 'lucide-react'
import { termById } from '@/shared/glossary'
import { lessonHref, lessonInfo } from '@/shared/lessons'

const WIDTH = 320
const EDGE = 12

/** Слово из словаря: пунктир под словом, по щелчку карточка с коротким объяснением. Читать дальше она не мешает. */
export function TermWord({ id, children }: { id: string; children?: ReactNode }) {
  const term = termById(id)
  const word = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const cardId = useId()
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null)
  /** Открыли клавишей: фокус переходит в карточку, чтобы до ссылки в ней дошёл Tab. */
  const byKey = useRef(false)

  // Место карточки: под словом, а если внизу тесно - над ним. Меряем до показа, чтобы она не прыгала.
  useLayoutEffect(() => {
    if (!open || !word.current || !card.current) return
    const box = word.current.getBoundingClientRect()
    const height = card.current.offsetHeight
    const width = Math.min(WIDTH, window.innerWidth - EDGE * 2)
    const below = box.bottom + 6
    setPlace({
      left: Math.max(EDGE, Math.min(box.left, window.innerWidth - width - EDGE)),
      top: below + height > window.innerHeight - EDGE && box.top - height - 6 > EDGE ? box.top - height - 6 : below,
    })
  }, [open])

  useEffect(() => {
    if (place && byKey.current) card.current?.focus({ preventScroll: true })
    byKey.current = false
  }, [place])

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      close()
      word.current?.focus()
    }
    const onPointer = (event: PointerEvent) => {
      const inside = event.target instanceof Node && (word.current?.contains(event.target) || card.current?.contains(event.target))
      if (!inside) close()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('scroll', close, { passive: true, capture: true })
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('scroll', close, { capture: true })
      window.removeEventListener('resize', close)
    }
  }, [open])

  // Опечатку в id ловит тест уроков, а читателю в любом случае остаётся текст.
  if (!term) return <>{children ?? id}</>
  const lesson = term.lesson && lessonInfo(term.lesson)
  return (
    <>
      <button
        ref={word}
        type="button"
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        onClick={(event) => {
          byKey.current = event.detail === 0
          setPlace(null)
          setOpen(!open)
        }}
        className="cursor-help rounded-xs text-left underline decoration-ink-3 decoration-dotted decoration-[1.5px] underline-offset-[0.22em] hover:bg-tape-soft hover:decoration-ink aria-expanded:bg-tape-soft"
      >
        {children ?? term.word}
      </button>
      {open &&
        createPortal(
          <div
            ref={card}
            id={cardId}
            role="note"
            tabIndex={-1}
            className="fixed z-50 rounded-xl border border-line bg-paper p-4 text-[15px] leading-relaxed text-ink shadow-panel"
            style={{ width: `min(${WIDTH}px, calc(100vw - ${EDGE * 2}px))`, ...(place ?? { left: 0, top: 0, visibility: 'hidden' }) }}
          >
            <p className="font-semibold">{term.word}</p>
            {term.full && <p className="text-sm text-ink-2">{term.full}</p>}
            <p className="mt-1.5">{term.text}</p>
            {lesson && (
              <a href={lessonHref(lesson.id)} onClick={() => setOpen(false)} className="mt-2 inline-flex items-center gap-1 text-sm font-medium underline underline-offset-2 hover:bg-tape-soft">
                Урок «{lesson.title}»
                <ArrowRight aria-hidden className="size-3.5" />
              </a>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
