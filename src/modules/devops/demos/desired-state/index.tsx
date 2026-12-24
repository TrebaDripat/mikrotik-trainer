import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Minus, Plus, Server, Trash2 } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { IconButton, Rich } from '@/shared/ui'
import { have, MAX, NODES, remove, settled, setWant, setWatching, START, step, told, type Pod } from './logic'

const LOOK: Record<Pod['state'], string> = {
  Running: 'border-lan bg-lan text-white hover:border-bad hover:bg-bad',
  ContainerCreating: 'border-dashed border-lan bg-lan-soft text-lan',
  Terminating: 'border-dashed border-bad bg-bad-soft text-bad',
}

function PodTile({ pod, onRemove }: { pod: Pod; onRemove: () => void }) {
  const alive = pod.state === 'Running'
  return (
    <motion.li layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ duration: 0.25 }}>
      <button
        type="button"
        disabled={!alive}
        onClick={onRemove}
        aria-label={`Копия ${pod.tail}, ${pod.state}${alive ? '. Удалить' : ''}`}
        className={cx('flex w-full items-center justify-between gap-1 rounded-lg border-2 px-2 py-1 text-left transition-colors duration-150 disabled:cursor-default', LOOK[pod.state])}
      >
        <span className="min-w-0">
          <span className="block font-mono text-[15px] leading-5 font-semibold">{pod.tail}</span>
          <span className="block text-[13px] leading-4.5">{pod.state}</span>
        </span>
        {alive && <Trash2 aria-hidden className="size-4 shrink-0" />}
      </button>
    </motion.li>
  )
}

/** «Хочу» и «есть»: ученик удаляет копии и меняет число, а кластер сам убирает разницу. */
export default function DesiredState() {
  const [world, setWorld] = useState(START)
  const { want, pods, watching } = world
  const now = have(world)
  const even = now === want

  // Один круг сравнения в секунду, пока «хочу» и «есть» не сойдутся.
  useEffect(() => {
    if (settled(world)) return
    const timer = setTimeout(() => setWorld(step), 1100)
    return () => clearTimeout(timer)
  }, [world])

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)_1.75rem_minmax(0,1fr)] items-center gap-x-2 sm:gap-x-4">
        <div>
          <p className="text-[15px] font-semibold">Хочу</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="font-mono text-[17px]">
              replicas: <b className="font-semibold">{want}</b>
            </span>
            <span className="flex gap-1.5">
              <IconButton label="На одну копию меньше" disabled={want === 0} onClick={() => setWorld(setWant(world, want - 1))}>
                <Minus aria-hidden className="size-4.5" />
              </IconButton>
              <IconButton label="На одну копию больше" disabled={want === MAX} onClick={() => setWorld(setWant(world, want + 1))}>
                <Plus aria-hidden className="size-4.5" />
              </IconButton>
            </span>
          </div>
        </div>
        <motion.span key={String(even)} aria-hidden initial={{ scale: 1.5 }} animate={{ scale: 1 }} transition={{ duration: 0.25 }} className={cx('text-center text-3xl font-semibold', even ? 'text-ok' : 'text-bad')}>
          {even ? '=' : '≠'}
        </motion.span>
        <div>
          <p className="text-[15px] font-semibold">Есть</p>
          <p className="mt-1 flex min-h-10 items-center text-[17px]">
            <span>
              <b className="font-mono font-semibold">{now}</b> {plural(now, 'копия работает', 'копии работают', 'копий работает')}
            </span>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        {NODES.map((node) => (
          <section key={node} aria-label={`Сервер ${node}`} className="rounded-lg bg-sunken p-2 ring-1 ring-line ring-inset sm:p-3">
            <h4 className="flex items-center gap-2 text-[15px] font-semibold">
              <Server aria-hidden className="size-4.5 text-ink-2" />
              {node}
            </h4>
            <ul className="mt-2 grid min-h-[156px] content-start gap-1.5 sm:min-h-[102px] sm:grid-cols-2">
              <AnimatePresence initial={false} mode="popLayout">
                {pods
                  .filter((pod) => pod.node === node)
                  .map((pod) => (
                    <PodTile key={pod.tail} pod={pod} onRemove={() => setWorld(remove(world, pod.tail))} />
                  ))}
              </AnimatePresence>
            </ul>
          </section>
        ))}
      </div>

      <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-[15px] font-medium">
        <input type="checkbox" className="size-4.5 shrink-0 accent-ink" checked={watching} onChange={(event) => setWorld(setWatching(world, event.target.checked))} />
        <span>
          Работает <span className="font-mono text-[14px]">controller-manager</span>: он и сравнивает
        </span>
      </label>
      <p role="status" className="min-h-[4.6em] max-w-[68ch] text-[16px] sm:min-h-[3.2em]">
        <Rich text={told(world)} />
      </p>
    </div>
  )
}
