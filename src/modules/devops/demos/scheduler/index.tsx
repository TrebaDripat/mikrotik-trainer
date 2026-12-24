import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Hourglass, Lock, Plus, Server, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { add, busy, drop, KINDS, message, NODES, promised, ROOM, START, told, waiting, type Kind, type NodeName, type Pod } from './logic'

/** Высота шкалы: половина ядра занимает 38 px, на такой кирпич ещё удобно нажать. */
const HEIGHT = 152
const LOOK: Record<Kind, string> = { api: 'bg-lan text-white', worker: 'bg-ink-3 text-white', report: 'bg-steel text-ink' }
const KIND_LIST: readonly Kind[] = ['api', 'worker', 'report']

/** Шкала обещаний: поды складываются снизу вверх. Процессорные кирпичи нажимаются, память только показывает. */
function Tank({ title, total, unit, used, pods, size, onDrop }: { title: string; total: number; unit: string; used: number; pods: Pod[]; size: (kind: Kind) => number; onDrop?: (id: number) => void }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[13px] leading-tight font-medium">{title}</p>
      <ul aria-hidden={onDrop ? undefined : true} aria-label={onDrop && 'Поды на узле'} className="mt-1 flex flex-col-reverse overflow-hidden rounded-md bg-paper ring-1 ring-ink-3 ring-inset" style={{ height: HEIGHT }}>
        <AnimatePresence initial={false}>
          {pods.map(({ id, kind }) => {
            const inside = (
              <>
                <span className="truncate font-mono text-[13px] leading-none font-semibold">{onDrop ? kind : `${size(kind)}${unit}`}</span>
                {onDrop && <X aria-hidden className="size-3.5 shrink-0 max-sm:hidden" strokeWidth={2.5} />}
              </>
            )
            const look = cx('flex size-full items-center justify-between gap-1 border-t border-paper px-1.5 sm:px-2.5', LOOK[kind])
            return (
              <motion.li key={id} initial={{ height: 0, opacity: 0 }} animate={{ height: (size(kind) / total) * HEIGHT, opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3 }} className="shrink-0 overflow-hidden">
                {onDrop ? (
                  <button type="button" onClick={() => onDrop(id)} aria-label={`Убрать ${kind}, ${size(kind)}${unit}`} className={cx(look, 'transition-colors duration-150 hover:bg-bad hover:text-white')}>
                    {inside}
                  </button>
                ) : (
                  <span className={look}>{inside}</span>
                )}
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
      <p className="mt-1 text-[13px] leading-tight text-ink-2 tabular-nums">
        <b className="font-semibold text-ink">
          {used}
          {unit}
        </b>{' '}
        из {total}
        {unit}
      </p>
    </div>
  )
}

function Node({ name, pods, onDrop }: { name: NodeName; pods: Pod[]; onDrop: (id: number) => void }) {
  const here = pods.filter((pod) => pod.node === name)
  const { cpu, mem } = promised(pods, name)
  return (
    <section aria-label={`Узел ${name}`} className="rounded-lg bg-sunken p-2 ring-1 ring-line ring-inset sm:p-3">
      <h4 className="flex flex-wrap items-center gap-x-2 text-[15px] font-semibold">
        <Server aria-hidden className="size-4.5 text-ink-2" />
        {name}
        <span className="text-[14px] font-normal text-ink-2">
          <span className="max-sm:hidden">на деле </span>занят на {busy(pods, name)}&nbsp;%
        </span>
      </h4>
      <div className="mt-2 flex gap-2 sm:gap-4">
        <Tank title="Процессор" total={ROOM.cpu} unit="m" used={cpu} pods={here} size={(kind) => KINDS[kind].cpu} onDrop={onDrop} />
        <Tank title="Память" total={ROOM.mem} unit="Mi" used={mem} pods={here} size={(kind) => KINDS[kind].mem} />
      </div>
    </section>
  )
}

/** Планировщик: ученик ставит поды с запросами, убирает их и видит, кто не влез и какими словами об этом говорит кластер. */
export default function Scheduler() {
  const [pods, setPods] = useState(START)
  const queue = waiting(pods)
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Поставить под" className="flex flex-wrap items-center gap-1.5">
        {KIND_LIST.map((kind) => (
          <Button key={kind} size="sm" className="min-h-9 gap-1.5 px-2.5" disabled={queue.length >= 3} onClick={() => setPods((now) => add(now, kind))}>
            <Plus aria-hidden className="size-4" />
            <span className="font-mono">{kind}</span>
            <span className="font-normal text-ink-2 tabular-nums">
              {KINDS[kind].cpu}m, {KINDS[kind].mem}Mi
            </span>
          </Button>
        ))}
        <span className="ml-1 text-[14px] text-ink-2">Щелчок по поду — минус копия.</span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-4">
        {NODES.map((name) => (
          <Node key={name} name={name} pods={pods} onDrop={(id) => setPods((now) => drop(now, id))} />
        ))}
      </div>
      {/* На телефоне эта строка уходит вниз: событие и вывод тогда видны вместе с узлами. */}
      <p className="flex items-start gap-2 text-[14px] text-ink-2 max-sm:order-last">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
        Третий узел, shop-1, управляющий: поды магазина туда не пускают. А report считает продажи для директора.
      </p>

      {queue.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-ink px-3 py-2 text-white">
          <ul aria-label="Ждут места" className="flex flex-wrap items-center gap-1.5">
            {queue.map(({ id, kind }) => (
              <li key={id}>
                <button type="button" onClick={() => setPods((now) => drop(now, id))} aria-label={`Убрать ждущий ${kind}`} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-dashed border-steel px-3 font-mono text-[14px] transition-colors duration-150 hover:bg-white/12">
                  <Hourglass aria-hidden className="size-4" />
                  {kind} Pending
                </button>
              </li>
            ))}
          </ul>
          <p className="font-mono text-[14px] leading-snug">{message(pods, queue[0]!.kind)}</p>
        </div>
      )}
      <p role="status" className="min-h-[4.6em] max-w-[72ch] text-[16px] sm:min-h-[3.2em]">
        <Rich text={told(pods)} />
      </p>
    </div>
  )
}
