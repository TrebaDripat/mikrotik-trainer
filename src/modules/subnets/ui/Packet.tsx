import { AnimatePresence, motion } from 'framer-motion'
import { X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import type { VlanId } from '../logic/vlan'

/** Цветная наклейка VLAN: синяя - офис, оранжевая - гости. */
export function Sticker({ vlan, className }: { vlan: VlanId; className?: string }) {
  return (
    <span className={cx('rounded-[3px] px-1.5 text-[13px] leading-[18px] font-bold whitespace-nowrap shadow-sm', vlan === 10 ? 'bg-office text-white' : 'bg-guest-fill text-ink', className)}>
      VLAN {vlan}
    </span>
  )
}

/**
 * Задержка приходит через custom: снятая наклейка исчезает уже без новых пропсов
 * и иначе доживала бы со старой задержкой на пакете, который начал путь заново.
 */
const STICKER = {
  off: { opacity: 0, scale: 0.4, rotate: -30 },
  on: (delay: number) => ({ opacity: 1, scale: 1, rotate: -5, transition: { delay, duration: 0.2 } }),
  gone: (delay: number) => ({ opacity: 0, y: -22, rotate: 25, transition: { delay, duration: delay > 0 ? 0.25 : 0 } }),
}
const STOP = {
  off: { opacity: 0 },
  on: (delay: number) => ({ opacity: 1, transition: { delay, duration: 0.15 } }),
  gone: { opacity: 0, transition: { duration: 0 } },
}

/** Пакет: белая карточка со значком отправителя. delay - сколько секунд ждать, пока он долетит до места, где меняется наклейка. */
export function Packet({ icon: Icon, tag, stopped, delay }: { icon: LucideIcon; tag: VlanId | null; stopped: boolean; delay: number }) {
  return (
    <span className="relative grid h-10 w-15 place-items-center rounded-md border-2 border-ink bg-paper text-ink shadow-[0_3px_8px_rgb(23_35_43/0.28)]">
      <Icon aria-hidden className="size-5.5" />
      <AnimatePresence initial={false} custom={delay}>
        {tag && (
          <motion.span key={tag} custom={delay} variants={STICKER} initial="off" animate="on" exit="gone" className="absolute -top-3.5 -right-7">
            <Sticker vlan={tag} />
          </motion.span>
        )}
        {stopped && (
          <motion.span key="stop" custom={delay} variants={STOP} initial="off" animate="on" exit="gone" className="absolute -bottom-3 -left-3 grid size-6 place-items-center rounded-full border-2 border-paper bg-bad text-white">
            <X aria-hidden strokeWidth={3} className="size-4" />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}
