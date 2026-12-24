import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Megaphone, Package, ShieldCheck, ShieldX } from 'lucide-react'
import { cx } from '@/shared/cx'
import { MAC } from '@/shared/net/plan'
import { AddressChip } from '@/shared/ui'
import { caption, macOwner, macText } from '../label'
import { FOREIGN_MAC, UNKNOWN_MAC, type FieldId, type Side, type Step } from '../scenarios/types'
import { CARD, COPY, OLD_LINE } from './geometry'

const BOX = 'rounded-lg bg-[#dcba89] p-1.5 text-ink ring-1 ring-[#9a7442] shadow-[0_12px_22px_-10px_rgb(23_35_43/0.6)]'
const CHIP = 'text-[17px]!'

/**
 * Главный момент модуля. Старая наклейка отклеивается, уезжает наверх и остаётся там зачёркнутой,
 * а на её место ложится новая. Без анимации сразу видно конец: старое зачёркнуто, новое под ним.
 */
function Relabel({ before, after, at }: { before: Side; after: Side; at: number }) {
  return (
    <div className="relative" style={{ height: OLD_LINE + 28 }}>
      <motion.span aria-hidden className="absolute -inset-x-2.5 bottom-0 h-8 bg-tape" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: at + 0.4, duration: 0.2 }} />
      <motion.del
        className="absolute top-0 left-0 origin-left no-underline"
        initial={{ y: OLD_LINE, rotate: 0, scale: 1, opacity: 1 }}
        animate={{ y: [OLD_LINE, OLD_LINE - 24, 0], rotate: [0, -10, 0], scale: [1, 1.05, 0.83], opacity: [1, 1, 0.8] }}
        transition={{ delay: at, duration: 0.6, times: [0, 0.45, 1], ease: 'easeInOut' }}
      >
        <span className="sr-only">Было: </span>
        <AddressChip ip={before.ip} port={before.port} className={CHIP} />
        <motion.span aria-hidden className="absolute inset-x-0 top-1/2 h-0.5 origin-left bg-bad" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: at + 0.55, duration: 0.2 }} />
      </motion.del>
      <motion.ins
        className="absolute left-0 no-underline"
        style={{ top: OLD_LINE - 1 }}
        initial={{ opacity: 0, x: 60, y: -18, rotate: 9, scale: 1.15 }}
        animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }}
        transition={{ delay: at + 0.45, duration: 0.32, ease: 'easeOut' }}
      >
        <span className="sr-only">Стало: </span>
        <AddressChip ip={after.ip} port={after.port} className={CHIP} />
      </motion.ins>
    </div>
  )
}

/** Хозяин адреса меняется вместе с наклейкой, а не раньше неё. */
function NewOwner({ before, after, at }: { before: string; after: string; at: number }) {
  return (
    <span className="relative font-semibold">
      <motion.span aria-hidden className="absolute whitespace-nowrap" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ delay: at + 0.15, duration: 0.15 }}>
        {before}
      </motion.span>
      <motion.strong className="font-semibold" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: at + 0.5, duration: 0.2 }}>
        {after}
      </motion.strong>
    </span>
  )
}

function MacLine({ side, changed }: { side: Side; changed: boolean }) {
  const { mac } = side
  if (mac === UNKNOWN_MAC) return <p className="w-max rounded border border-dashed border-bad px-1 text-sm leading-[18px] font-medium text-bad">{macText(mac)}</p>
  if (mac === FOREIGN_MAC) return <p className="text-sm leading-5 text-ink-2">{macText(mac)}</p>
  return (
    <p className={cx('flex justify-between text-sm leading-5 whitespace-nowrap', changed && '-mx-2.5 bg-tape px-2.5')}>
      <span className="font-mono">{mac}</span>
      <strong className="font-semibold">{macOwner(side)}</strong>
    </p>
  )
}

function SideRow({ part, side, before, changed, at }: { part: 'from' | 'to'; side: Side; before?: Side; changed: FieldId[]; at: number }) {
  const relabelled = before && (changed.includes(`${part}Ip`) || changed.includes(`${part}Port`))
  const loud = side.mac === MAC.broadcast
  return (
    <div>
      <p className="flex items-center gap-1.5 text-sm leading-[18px]">
        <span className="text-ink-2">{part === 'from' ? 'От кого' : 'Кому'}</span>
        {relabelled ? <NewOwner before={caption(before, part)} after={caption(side, part)} at={at} /> : <strong className="font-semibold">{caption(side, part)}</strong>}
        {loud && <Megaphone aria-hidden className="size-4 shrink-0" />}
      </p>
      {relabelled ? <Relabel before={before} after={side} at={at} /> : <AddressChip ip={side.ip} port={side.port} className={CHIP} />}
      <MacLine side={side} changed={changed.includes(`${part}Mac`)} />
    </div>
  )
}

export function Stamp({ tone, at, className, children }: { tone: 'ok' | 'bad'; at: number; className?: string; children: ReactNode }) {
  return (
    <motion.p
      className={cx('absolute flex items-center gap-1 rounded-md border-2 bg-paper px-2 text-[17px] leading-7 font-semibold', tone === 'ok' ? 'border-ok text-ok' : 'border-bad text-bad', className)}
      initial={{ opacity: 0, scale: 1.7, rotate: -7 }}
      animate={{ opacity: 1, scale: 1, rotate: -7 }}
      transition={{ delay: at, duration: 0.22, ease: 'easeOut' }}
    >
      {children}
    </motion.p>
  )
}

/** Посылка: картонная коробка с наклейкой «От кого / Кому». */
export function ParcelCard({ step, before, changed, relabelAt }: { step: Step; before?: Step; changed: FieldId[]; relabelAt: number }) {
  const { parcel, stamp } = step
  return (
    <div role="group" aria-label={`Посылка: ${parcel.name}`} className={cx('relative', BOX)} style={{ width: CARD.w }}>
      <p className="flex h-7 items-center gap-1.5 px-1 pb-1 text-[15px] font-semibold">
        <Package aria-hidden className="size-4.5" />
        {parcel.name}
        {parcel.ttl !== undefined && (
          <span title="Запас прыжков" className={cx('ml-auto rounded-sm px-1.5 text-sm', before?.parcel.ttl !== undefined && before.parcel.ttl !== parcel.ttl ? 'bg-tape' : 'bg-paper/70')}>
            TTL <span className="font-mono">{parcel.ttl}</span>
          </span>
        )}
      </p>
      <div className="rounded-sm bg-paper px-2.5 py-1">
        <SideRow part="from" side={parcel.from} before={before?.parcel.from} changed={changed} at={relabelAt} />
        <hr className="my-1 border-t border-dashed border-steel" />
        <SideRow part="to" side={parcel.to} before={before?.parcel.to} changed={changed} at={relabelAt} />
      </div>
      {stamp && (
        <Stamp tone={stamp.tone} at={0.8} className={parcel.ttl === undefined ? '-top-3 -right-4' : '-right-4 -bottom-4'}>
          {stamp.tone === 'ok' ? <ShieldCheck aria-hidden className="size-4.5" /> : <ShieldX aria-hidden className="size-4.5" />}
          {stamp.text}
        </Stamp>
      )}
    </div>
  )
}

/** Копия крика, которую поймала камера. Адресована всем, но нужна не ей. */
export function CopyCard({ step, at }: { step: Step; at: number }) {
  return (
    <div className={cx('relative', BOX)} style={{ width: COPY.w }}>
      <motion.div initial={{ opacity: 1 }} animate={{ opacity: 0.55 }} transition={{ delay: at, duration: 0.25 }}>
        <p className="px-1 text-sm leading-5 font-semibold">{step.parcel.name}, копия</p>
        <div className="rounded-sm bg-paper px-2 py-0.5 text-sm leading-5">
          <p>
            <span className="text-ink-2">Кому</span> <strong className="font-semibold">всем сразу</strong>
          </p>
          <p className="font-mono">{MAC.broadcast}</p>
        </div>
      </motion.div>
      <Stamp tone="bad" at={at} className="-top-3 -right-6">
        не мне
      </Stamp>
    </div>
  )
}
