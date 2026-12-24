import type { CSSProperties } from 'react'
import { motion } from 'framer-motion'
import { HardDrive, Package, PackageCheck, PackageX, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import type { Box, Lamp, Seen, Tank } from './scene'

/** Из чего нарисована картинка сервера: лампочка, провод, посылка, часть, контейнер и ёмкость. */

const LAMP: Record<Lamp, string> = { ok: 'bg-ok', bad: 'bg-bad', off: 'border-2 border-ink-3 bg-paper', unknown: 'bg-steel' }
const WORD: Record<Lamp, string> = { ok: 'text-ok', bad: 'text-bad', off: 'text-ink-2', unknown: 'text-ink-2' }

/** Лампочка и состояние словом. Сменилось - лампочка вздрагивает: глаз ловит, что поменяла команда. */
export function State({ seen: { lamp, word }, className }: { seen: Seen; className?: string }) {
  return (
    <span className={cx('flex items-center gap-1.5 text-[14px] leading-[18px]', WORD[lamp], className)}>
      <motion.span key={word} aria-hidden initial={{ scale: 1.9 }} animate={{ scale: 1 }} transition={{ duration: 0.45 }} className={cx('size-2.5 shrink-0 rounded-full', LAMP[lamp])} />
      {word}
    </span>
  )
}

/** used - запрос здесь проходит, cut - здесь остановился, idle - эта дорога сейчас не нужна. */
export function Wire({ kind }: { kind: 'used' | 'cut' | 'idle' }) {
  return (
    <span aria-hidden className="relative ml-4.5 grid h-3 w-0 shrink-0 place-items-center @min-[580px]:ml-0 @min-[580px]:h-auto @min-[580px]:w-auto @min-[580px]:min-w-3 @min-[580px]:flex-1">
      <span
        className={cx(
          'h-full border-l-2 @min-[580px]:h-0 @min-[580px]:w-full @min-[580px]:border-t-2 @min-[580px]:border-l-0',
          kind === 'used' ? 'border-ink-3' : kind === 'cut' ? 'border-dashed border-bad' : 'border-line',
        )}
      />
      {kind === 'cut' && <X className="absolute size-4 text-bad" strokeWidth={3} />}
    </span>
  )
}

const PARCEL: Record<'moving' | 'back' | 'stuck', [LucideIcon, string]> = { moving: [Package, 'bg-wan'], back: [PackageCheck, 'bg-ok'], stuck: [PackageX, 'bg-bad'] }

/** Посылка едет по проводу: у покупателя стоит справа, к остальным подходит слева. У контейнеров провода нет, там она в углу. */
const PLACE = {
  after: '@min-[580px]:-right-6 @min-[580px]:top-1/2 @min-[580px]:-translate-y-1/2',
  before: '@min-[580px]:right-auto @min-[580px]:-left-6 @min-[580px]:top-1/2 @min-[580px]:-translate-y-1/2',
  corner: '@min-[580px]:top-auto @min-[580px]:bottom-0',
}

/** Запрос покупателя. layoutId переносит посылку от части к части: куда лететь, решает только разметка. */
export function Parcel({ mood, place, seconds }: { mood: keyof typeof PARCEL; place: keyof typeof PLACE; seconds: number }) {
  const [Icon, tone] = PARCEL[mood]
  return (
    <motion.span layoutId="shop-parcel" aria-hidden transition={{ duration: seconds, ease: 'easeInOut' }} className={cx('pointer-events-none absolute top-1 right-1 z-10 grid size-7 place-items-center rounded-md text-white shadow-panel', PLACE[place], tone)}>
      <Icon className="size-4.5" />
    </motion.span>
  )
}

export function Part({ name, icon: Icon, tone, seen }: { name: string; icon: LucideIcon; tone: string; seen: Seen }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 @min-[580px]:flex-col @min-[580px]:flex-nowrap @min-[580px]:items-start">
      <span className="flex items-center gap-1.5 text-[16px] leading-6 font-semibold whitespace-nowrap">
        <Icon aria-hidden className={cx('size-5 shrink-0', tone)} strokeWidth={2.25} />
        {name}
      </span>
      {/* Длинное состояние переносится: иначе «запущен руками» и «не проверено» вытолкнут соседей на ёмкости. */}
      <State seen={seen} className="@min-[580px]:max-w-24" />
      {seen.facts.map((fact) => (
        <span key={fact} className="text-[13px] leading-[17px] text-ink-2 tabular-nums">
          {fact}
        </span>
      ))}
    </span>
  )
}

/** Контейнер - длинный ящик в две строки: сверху имя и состояние, снизу образ, порты и тома. Не поместилось - есть карточка. */
export function BoxView({ box: { name, image, seen, ports, stores } }: { box: Box }) {
  return (
    <span className="block rounded-md bg-paper px-2 text-[13px] leading-4 ring-1 ring-ink/15">
      <span className="flex items-center justify-between gap-x-2">
        <span className="truncate font-mono font-semibold">{name}</span>
        <State seen={seen} className="shrink-0 text-[13px]! leading-4!" />
      </span>
      <span className="flex gap-x-2.5 text-ink-2">
        <span className="max-w-3/5 shrink-0 truncate font-mono" title={image}>
          {image}
        </span>
        {ports.length > 0 && <span className="shrink-0 tabular-nums">{ports.join(', ')}</span>}
        {stores.length > 0 && (
          <span className="flex min-w-0 items-center gap-1" title={stores.join(', ')}>
            <HardDrive aria-label="том" className="size-3.5 shrink-0" />
            <span className="truncate">{stores.join(', ')}</span>
          </span>
        )}
      </span>
    </span>
  )
}

/** Ёмкость с числом. Стоит и наполняется снизу; в тесноте ложится и наполняется слева, а рядом с контейнерами остаётся один процент. */
export function TankView({ tank: { name, percent, text, alarm }, lying }: { tank: Tank; lying: boolean }) {
  const up = !lying
  return (
    <span className={cx('flex flex-wrap items-baseline justify-between gap-x-2 text-[13px] leading-[17px]', up && '@min-[820px]:block')}>
      <span className={cx('whitespace-nowrap', alarm && 'font-semibold text-bad')}>
        {name}
        {percent === null ? <span className="sr-only"> не проверено</span> : <b className={cx('font-semibold tabular-nums', up && '@min-[820px]:sr-only')}> {percent} %</b>}
      </span>
      <span
        aria-hidden
        style={{ '--fill': `${percent ?? 0}%` } as CSSProperties}
        className={cx('relative order-last block h-2.5 w-full overflow-hidden rounded-sm border-2 bg-paper', alarm ? 'border-bad' : 'border-ink/30', up && '@min-[820px]:my-1 @min-[820px]:h-9 @min-[820px]:rounded-md')}
      >
        {percent !== null && <span className={cx('absolute bottom-0 left-0 h-full w-(--fill) transition-[width,height] duration-500 motion-reduce:transition-none', alarm ? 'bg-bad' : 'bg-steel', up && '@min-[820px]:h-(--fill) @min-[820px]:w-full')} />}
        {up && percent !== null && <b className={cx('absolute inset-0 hidden place-items-center text-[14px] font-semibold tabular-nums @min-[820px]:grid', alarm && 'text-white')}>{percent} %</b>}
      </span>
      <span className={cx('whitespace-nowrap text-ink-2 tabular-nums', lying && '@min-[820px]:hidden')}>{text}</span>
    </span>
  )
}
