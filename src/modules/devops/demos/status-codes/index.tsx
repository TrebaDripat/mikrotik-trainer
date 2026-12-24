import { useState } from 'react'
import { motion } from 'framer-motion'
import { AppWindow, Database, DoorOpen, User, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Rich } from '@/shared/ui'
import { blame, CASES, NODES, stateOf, type Case, type NodeId } from './logic'

const LOOK: Record<NodeId, { Icon: LucideIcon; soft: string; line: string }> = {
  buyer: { Icon: User, soft: 'bg-wan-soft text-wan', line: 'bg-wan' },
  nginx: { Icon: DoorOpen, soft: 'bg-office-soft text-office', line: 'bg-office' },
  api: { Icon: AppWindow, soft: 'bg-lan-soft text-lan', line: 'bg-lan' },
  db: { Icon: Database, soft: 'bg-guest-soft text-guest', line: 'bg-guest' },
}
const TONE = { ok: 'text-ok', asks: 'text-wan', bad: 'text-bad' }

/** Дорога запроса: кто ответил, до кого не дошло и где беда. */
function Road({ item }: { item: Case }) {
  return (
    <ol className="flex items-end" aria-label="Дорога запроса">
      {NODES.map(({ id, title }, index) => {
        const { Icon, soft, line } = LOOK[id]
        const state = stateOf(id, item)
        const speaks = item.speaker === id
        const went = NODES.findIndex((node) => node.id === item.reached) >= index
        return (
          <li key={id} className={cx('flex items-end', index > 0 && 'min-w-0 flex-1')}>
            {index > 0 && (
              // Постучали, но не открыли: до беды дорога пунктиром.
              <span aria-hidden className={cx('mb-11 min-w-2 flex-1', !went && item.broken === id ? 'h-1 border-t-4 border-dotted border-bad' : 'h-1 overflow-hidden rounded-full bg-line')}>
                <motion.span key={item.id} className={cx('block h-full origin-left', line)} initial={{ scaleX: 0 }} animate={{ scaleX: went ? 1 : 0 }} transition={{ duration: 0.25, delay: index * 0.15 }} />
              </span>
            )}
            <span className="flex w-[74px] flex-col items-center">
              <span className="grid h-9 place-items-start">
                {speaks && (
                  <motion.span layoutId="status-code" transition={{ duration: 0.3 }} className="relative rounded-md bg-ink px-2 py-0.5 font-mono text-[15px] font-semibold text-white after:absolute after:top-full after:left-1/2 after:-translate-x-1/2 after:border-x-4 after:border-t-4 after:border-x-transparent after:border-t-ink">
                    {item.code}
                  </motion.span>
                )}
              </span>
              <span className={cx('relative grid size-11 place-items-center rounded-lg transition-colors duration-200', state === 'passed' && soft, state === 'broken' && 'bg-bad-soft text-bad ring-2 ring-bad', state === 'unreached' && 'border border-dashed border-steel text-ink-3')}>
                <Icon aria-hidden className="size-6" strokeWidth={1.75} />
                {state === 'broken' && (
                  <span className="absolute -top-2 -right-2 grid size-5 place-items-center rounded-full bg-bad text-white">
                    <X aria-hidden className="size-3.5" strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className={cx('mt-1 text-[13px] leading-5 whitespace-nowrap', state === 'unreached' ? 'text-ink-3' : 'font-medium')}>
                {title}
                <span className="sr-only">{`${speaks ? ', отвечает' : ''}${state === 'broken' ? ', беда здесь' : state === 'unreached' ? ', запрос не дошёл' : ''}`}</span>
              </span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** Девять происшествий: ученик выбирает, что случилось, и видит число, того, кто его сказал, и к кому идти. */
export default function StatusCodes() {
  const [id, setId] = useState('dead')
  const item = CASES.find((one) => one.id === id)!
  const { text, tone } = blame(item.code)
  return (
    <div className="grid gap-x-7 gap-y-5 min-[720px]:grid-cols-[220px_minmax(0,1fr)]">
      <div role="group" aria-label="Что случилось" className="grid grid-cols-2 content-start gap-1.5 min-[720px]:grid-cols-1">
        {CASES.map((one) => (
          <button
            key={one.id}
            type="button"
            aria-pressed={one.id === id}
            onClick={() => setId(one.id)}
            className={cx('min-h-9 rounded-lg border px-3 py-1 text-left text-[15px] leading-tight font-medium transition-colors duration-150', one.id === id ? 'border-ink bg-ink text-white' : 'border-line bg-paper hover:border-ink-3 hover:bg-sunken')}
          >
            {one.title}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        <Road item={item} />
        <div role="status" className="min-h-[15.5rem]">
          <motion.div key={id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="space-y-3">
            <p>
              <span className="block font-mono text-[20px] leading-tight font-semibold">{item.code === null ? 'Кода нет' : `${item.code} ${item.phrase}`}</span>
              <span className={cx('text-[15px] font-semibold', TONE[tone])}>{text}</span>
            </p>
            <dl className="grid gap-x-4 gap-y-1.5 text-[16px] sm:grid-cols-[auto_minmax(0,1fr)]">
              {[
                ['Что произошло', item.happened],
                ['К кому идти', item.go],
              ].map(([title, body]) => (
                <div key={title} className="sm:contents">
                  <dt className="text-[15px] text-ink-2 sm:pt-px">{title}</dt>
                  <dd>
                    <Rich text={body!} />
                  </dd>
                </div>
              ))}
            </dl>
            {item.look && (
              <p className="rounded-lg bg-ink px-4 py-2 font-mono text-[14px] [overflow-wrap:anywhere] text-white">
                <span className="text-steel">$ </span>
                {item.look}
              </p>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  )
}
