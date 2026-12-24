import { useId } from 'react'
import { motion } from 'framer-motion'
import { Check, OctagonX, Package, Play } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, usePlayback } from '@/shared/ui'
import { CHAIN, HEALTHY, reachedNode, type LabRun, type LabStep } from '../logic/faults'
import { cargoText, CHECK_TEXT, nodeTexts, STOP_TEXT } from '../texts/faults'
import { Sticker } from '../ui/Packet'

const NAMES = nodeTexts(HEALTHY).map((node) => node.name)
const CAPTION = 'absolute inset-x-1 text-center text-sm leading-tight text-ok max-lg:hidden'

/** Дорожка одной проверки: пакет идёт от узла к узлу и встаёт там, где его остановили. */
export function CheckLane({ run, index, autoPlay, onIndex, onStart }: { run: LabRun; index: number; autoPlay: boolean; onIndex: (index: number) => void; onStart: () => void }) {
  usePlayback({ length: run.steps.length, index, onChange: onIndex, stepMs: 750, autoPlay })
  // Свой номер у каждого запуска: иначе новый пакет прилетал бы на старт с места прежней остановки.
  const cargoId = useId()
  const text = CHECK_TEXT[run.check]
  const step = run.steps[Math.min(index, run.steps.length - 1)]!
  const reached = reachedNode(run, index)
  const done = index >= run.steps.length - 1 && !run.reason
  /** Имя уже превратилось в адрес: роутер ответил как DNS-сервер. */
  const resolved = run.steps.slice(0, index + 1).some((item) => item.cargo === 'address')
  return (
    <div className="grid grid-cols-1 items-center gap-y-2 border-t border-line py-3 min-[1400px]:grid-cols-[208px_minmax(0,1fr)] min-[1400px]:py-0">
      <Button onClick={onStart} className="justify-self-start whitespace-nowrap">
        <Play aria-hidden className="size-4" />
        {text.button}
      </Button>
      <ol className="lg:grid lg:grid-cols-6" aria-label={`Путь пакета: ${text.button}`}>
        {CHAIN.map((node, at) => {
          const here = step.node === node
          const passed = at <= reached && !(here && step.stop)
          const stop = here && step.stop ? STOP_TEXT[step.stop] : null
          const isTarget = node === 'target'
          return (
            <li key={node} className="relative flex min-h-12 items-center gap-3 lg:block lg:h-24">
              <span aria-hidden className="absolute inset-y-0 left-1/2 border-l border-dashed border-steel max-lg:hidden" />
              <span className="relative w-10 shrink-0 self-stretch lg:absolute lg:inset-0 lg:w-auto">
                {at > 0 && <Track on={reached >= at} side="before" />}
                {at < CHAIN.length - 1 && <Track on={reached > at} side="after" />}
                <Dot passed={passed} big={isTarget && done} />
                {here && (
                  <motion.span layoutId={cargoId} layout="position" transition={{ duration: 0.6, ease: 'easeInOut' }} className="absolute top-1/2 left-1/2 z-10 -translate-1/2">
                    <Cargo run={run} step={step} />
                  </motion.span>
                )}
              </span>
              <span className={cx('py-1 text-[15px] lg:sr-only', here ? 'font-semibold' : passed ? 'text-ink' : 'text-ink-3')}>
                {NAMES[at]}
                {isTarget && `: ${text.target}`}
                {stop && (
                  <span className="mt-0.5 block text-sm font-normal text-bad">
                    <strong className="font-semibold">{stop.who}.</strong> {stop.why}
                  </span>
                )}
              </span>
              {isTarget && (
                <span aria-hidden className={cx('absolute inset-x-0 top-3 text-center font-mono text-sm font-semibold max-lg:hidden', done ? 'text-ok' : 'text-ink-2')}>{text.target}</span>
              )}
              {isTarget && done && <span aria-hidden className={cx(CAPTION, 'top-[calc(50%+18px)] font-semibold')}>{text.done}</span>}
              {node === 'router' && resolved && <span aria-hidden className={cx(CAPTION, 'top-[calc(50%+14px)]')}>DNS ответил</span>}
              {stop && (
                <span aria-hidden className="absolute top-1/2 left-[calc(50%+50px)] z-10 w-51 -translate-y-1/2 rounded-lg bg-bad-soft px-2.5 py-1.5 text-sm leading-snug text-bad max-lg:hidden min-[1400px]:left-[calc(50%+72px)] min-[1400px]:w-60 min-[1400px]:px-3 min-[1400px]:py-2">
                  <strong className="block min-[1400px]:text-[15px]">{stop.who}</strong>
                  {step.stop === 'tag-mismatch' ? <TagMismatch /> : stop.why}
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Чего ждал порт и что ему принесли: несовпадение наклеек видно, а не описано. */
function TagMismatch() {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      ждал
      <Sticker vlan={10} />
      пришло
      <span className="rounded-[3px] border border-dashed border-bad px-1 text-[13px] leading-4">пусто</span>
    </span>
  )
}

/** Половина дорожки до узла или после него: сплошная там, где пакет уже прошёл. */
function Track({ on, side }: { on: boolean; side: 'before' | 'after' }) {
  const tone = on ? 'border-ok border-solid' : 'border-steel border-dashed'
  return (
    <>
      <span aria-hidden className={cx('absolute top-1/2 -translate-y-1/2 border-t-4 transition-colors duration-200 max-lg:hidden', side === 'before' ? 'right-1/2 left-0' : 'right-0 left-1/2', tone)} />
      <span aria-hidden className={cx('absolute left-1/2 -translate-x-1/2 border-l-4 transition-colors duration-200 lg:hidden', side === 'before' ? 'top-0 bottom-1/2' : 'top-1/2 bottom-0', tone)} />
    </>
  )
}

function Dot({ passed, big }: { passed: boolean; big: boolean }) {
  return (
    <span className={cx('absolute top-1/2 left-1/2 grid -translate-1/2 place-items-center rounded-full border-2 transition-colors duration-200', big ? 'size-8' : 'size-5', passed ? 'border-ok bg-ok text-white' : 'border-steel bg-paper')}>
      {passed && <Check aria-hidden strokeWidth={3} className={big ? 'size-5' : 'size-3'} />}
    </span>
  )
}

function Cargo({ run, step }: { run: LabRun; step: LabStep }) {
  const Icon = step.stop ? OctagonX : Package
  return (
    <span className={cx('relative flex h-9 items-center gap-1.5 rounded-md border-2 px-2 text-sm font-semibold whitespace-nowrap shadow-[0_3px_8px_rgb(23_35_43/0.22)]', step.stop ? 'border-bad bg-bad text-white' : 'border-ink bg-paper text-ink')}>
      <Icon aria-hidden className="size-4.5 shrink-0" />
      <span className="max-lg:hidden">{step.stop ? 'стоп' : cargoText(run.check, step.cargo)}</span>
      {step.tagged && (
        <span className="absolute -top-3.5 -right-3 -rotate-3">
          <Sticker vlan={10} />
        </span>
      )}
    </span>
  )
}
