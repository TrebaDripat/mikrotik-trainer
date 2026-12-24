import { motion } from 'framer-motion'
import { Check, TriangleAlert, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { changeById, type ChangeId } from './changes'
import { CHANGE_ICON } from './icons'

/** caught - снята с ленты, bad - навредила покупателям, ok - доехала и всё хорошо. */
type Mark = 'caught' | 'bad' | 'ok'
const MARK = {
  caught: { icon: X, badge: 'bg-ink-2', card: 'border-ink-3 text-ink-2', word: 'снята с ленты' },
  bad: { icon: TriangleAlert, badge: 'bg-bad', card: 'border-bad text-bad', word: 'навредила покупателям' },
  ok: { icon: Check, badge: 'bg-ok', card: 'border-ok text-ok', word: 'доехала' },
}

const CARD = 'relative z-10 grid size-8 shrink-0 place-items-center rounded-md border-2 bg-paper'

/**
 * Правка на ленте. layoutId один на все места, поэтому она сама переезжает из стопки под этап, в лоток и к покупателям.
 * seat меняется, когда соседи подвинулись; без него жетон дёргался бы вслед за каждой новой строкой текста над лентой.
 */
export function Token({ id, chosen, mark, seat = 0, onChoose }: { id: ChangeId; chosen: boolean; mark?: Mark; seat?: number; onChoose?: (id: ChangeId) => void }) {
  const Icon = CHANGE_ICON[id]
  const { name } = changeById(id)
  const look = mark && MARK[mark]
  const move = { layoutId: `change-${id}`, layoutDependency: seat, transition: { duration: 0.34, ease: 'easeInOut' as const }, title: name }
  const className = cx(CARD, look ? look.card : 'border-ink text-ink', chosen && 'ring-2 ring-tape')
  const face = (
    <>
      <Icon aria-hidden className="size-4.5" />
      <span className="sr-only">
        {name}
        {look && `: ${look.word}`}
      </span>
      {look && (
        <span className={cx('absolute -right-2 -bottom-2 grid size-4.5 place-items-center rounded-full border-2 border-paper text-white', look.badge)}>
          <look.icon aria-hidden className="size-2.5" strokeWidth={3.5} />
        </span>
      )}
    </>
  )
  // На карточке стопки жетон лежит внутри label, вторая кнопка там ни к чему.
  if (!onChoose)
    return (
      <motion.span {...move} className={className}>
        {face}
      </motion.span>
    )
  return (
    <motion.button type="button" {...move} onClick={() => onChoose(id)} className={cx(className, "before:absolute before:-inset-1 before:content-['']")}>
      {face}
    </motion.button>
  )
}
