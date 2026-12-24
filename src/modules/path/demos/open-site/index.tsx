import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { lessonHref, lessonInfo } from '@/shared/lessons'
import { Button, Rich } from '@/shared/ui'
import { stateOf, STEPS, type StepState } from './logic'

const LOOK: Record<StepState, string> = {
  done: 'bg-ok-soft text-ok',
  here: 'bg-tape text-ink',
  broken: 'bg-bad text-white',
  ahead: 'bg-sunken text-ink-2 ring-1 ring-line ring-inset hover:bg-ground',
  unreached: 'border border-dashed border-steel text-ink-3 hover:bg-sunken',
}
const SAID: Record<StepState, string> = { done: 'пройден', here: 'сейчас здесь', broken: 'сломан', ahead: 'впереди', unreached: 'не дошло' }

/** Лента шагов от включения ноутбука до страницы. Каждый шаг можно сломать и увидеть, что скажет человек. */
export default function OpenSite() {
  const [current, setCurrent] = useState(1)
  const [broken, setBroken] = useState(false)
  const step = STEPS[current]!

  return (
    <div className="@container space-y-4">
      <ol className="grid grid-cols-3 gap-1.5 @2xl:grid-cols-9">
        {STEPS.map(({ name }, index) => {
          const state = stateOf(index, current, broken)
          return (
            <li key={name}>
              <button
                type="button"
                aria-current={index === current ? 'step' : undefined}
                aria-label={`Шаг ${index + 1}, ${name}: ${SAID[state]}`}
                onClick={() => setCurrent(index)}
                className={cx('flex min-h-10 w-full items-center justify-center gap-1 rounded-md px-1 text-[14px] font-medium transition-colors duration-150', LOOK[state])}
              >
                {state === 'done' && <Check aria-hidden className="size-3.5 shrink-0" strokeWidth={3} />}
                {state === 'broken' && <X aria-hidden className="size-3.5 shrink-0" strokeWidth={3} />}
                {name}
              </button>
            </li>
          )
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button look="secondary" disabled={current === 0} onClick={() => setCurrent(current - 1)}>
          <ArrowLeft aria-hidden className="size-4" />
          Назад
        </Button>
        <Button look="primary" disabled={current === STEPS.length - 1} onClick={() => setCurrent(current + 1)}>
          Дальше
          <ArrowRight aria-hidden className="size-4" />
        </Button>
        <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-[15px] font-medium">
          <input type="checkbox" className="size-4.5 accent-bad" checked={broken} onChange={(event) => setBroken(event.target.checked)} />
          Сломать этот шаг
        </label>
      </div>

      <div role="status" className="min-h-52 @2xl:min-h-40">
        <motion.div key={`${current}-${broken}`} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }} className="max-w-[68ch] space-y-2 text-[16px]">
          <h4 className="text-[17px] font-semibold">
            Шаг {current + 1}. {step.name}
          </h4>
          {broken ? (
            <>
              <p className="font-medium text-bad">{step.broken}</p>
              <p>
                <span className="text-ink-2">Что видит человек:</span> <Rich text={step.sees} />
              </p>
              <p>
                <span className="text-ink-2">Где искать:</span> <Rich text={step.look} />
              </p>
            </>
          ) : (
            <p>
              <Rich text={step.happens} />
            </p>
          )}
          <p className="text-[15px]">
            Об этом урок{' '}
            <a href={lessonHref(step.lesson)} className="font-medium underline decoration-steel underline-offset-4 hover:decoration-ink">
              «{lessonInfo(step.lesson).title}»
            </a>
          </p>
        </motion.div>
      </div>
    </div>
  )
}
