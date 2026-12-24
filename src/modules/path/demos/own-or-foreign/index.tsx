import { useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Building2, Cctv, Check, Globe, Laptop, Router, Smartphone, X, type LucideIcon } from 'lucide-react'
import { maskText } from '@/shared/net/ip'
import { cx } from '@/shared/cx'
import { AddressChip, Segmented } from '@/shared/ui'
import { decide, GATEWAY, OWN, PREFIXES, TARGETS, type Decision, type Target, type TargetId } from './logic'

const ICON: Record<TargetId, LucideIcon> = { camera: Cctv, site: Globe, guest: Smartphone, branch: Building2 }

function told({ hand, works }: Decision, { id, name }: Target, prefix: number): string {
  if (hand === 'nobody') return `Маска слишком узкая. ${name} теперь чужой адрес, но и шлюз тоже чужой: до двери не дойти, чтобы в неё выйти. Рассчитывать на связь нельзя.`
  if (hand === 'neighbour' && !works) return `Маска слишком широкая, и адрес показался соседним. Ноутбук зовёт его в своей сети, а там такого нет. Роутер помог бы, но его никто не попросил.`
  if (hand === 'neighbour') return prefix === 24 ? 'Номера сетей совпали, это сосед. Роутер не нужен, посылку отнесёт свитч.' : 'Камера и правда рядом, поэтому всё работает. Так неверная маска и прячется: попробуй второй офис.'
  if (id === 'site') return 'Номера разные, адрес чужой. Ноутбук отдаёт посылку шлюзу, дальше дорогу ищет роутер.'
  return 'Номера разные, адрес чужой. Посылка у шлюза, а довезти её или не пустить, решит уже роутер.'
}

function Step({ number, title, delay, children }: { number: number; title: string; delay: number; children: ReactNode }) {
  const still = useReducedMotion()
  return (
    <motion.li initial={still ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: still ? 0 : delay, duration: 0.25 }} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2 py-3 text-[16px]">
      <span aria-hidden className="grid size-6 place-items-center rounded-full bg-ink text-[14px] font-semibold text-white">
        {number}
      </span>
      <div>
        <p className="font-medium">{title}</p>
        <div className="mt-1.5">{children}</div>
      </div>
    </motion.li>
  )
}

/** Как ноутбук решает, кому отдать пакет, и что будет, если ему испортить маску. */
export default function OwnOrForeign() {
  const [targetId, setTargetId] = useState<TargetId>('branch')
  const [prefix, setPrefix] = useState('24')
  const mask = Number(prefix)
  const target = TARGETS.find((item) => item.id === targetId)!
  const decision = decide(target.ip, mask)
  const { same, hand, works } = decision
  const HandIcon = hand === 'neighbour' ? ICON[target.id] : Router

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-6 gap-y-3 text-[15px]">
        <div>
          <p className="mb-1 font-medium">Кому пишет ноутбук</p>
          <Segmented label="Кому пишет ноутбук" options={TARGETS.map((item) => ({ value: item.id, label: item.name }))} value={targetId} onChange={setTargetId} />
        </div>
        <div>
          <p className="mb-1 font-medium">Маска на ноутбуке</p>
          <Segmented label="Маска на ноутбуке" options={PREFIXES.map((item) => ({ value: String(item), label: item === 24 ? '/24, верная' : `/${item}` }))} value={prefix} onChange={setPrefix} />
        </div>
      </div>

      <ol key={`${targetId}-${prefix}`} className="divide-y divide-line border-y border-line">
        <Step number={1} title={`Наложил маску ${maskText(mask)} на оба адреса`} delay={0}>
          <dl className="grid gap-x-6 gap-y-2 text-[15px] min-[560px]:grid-cols-2">
            {[
              { who: 'Ноутбук', ip: OWN, net: decision.ownNet },
              { who: target.name, ip: target.ip, net: decision.targetNet },
            ].map((side) => (
              <div key={side.who}>
                <dt>
                  {side.who} <AddressChip ip={side.ip} />
                </dt>
                <dd className="mt-1 text-ink-2">
                  номер сети <b className={cx('font-mono font-semibold', same ? 'text-lan' : 'text-ink')}>{side.net}</b>
                </dd>
              </div>
            ))}
          </dl>
        </Step>
        <Step number={2} title="Сравнил номера сетей" delay={0.3}>
          <p>
            {same ? 'Одинаковые: ' : 'Разные: '}
            <b className="font-semibold">{same ? 'свой' : 'чужой'}</b>
          </p>
        </Step>
        <Step number={3} title={same ? 'Отдаёт прямо соседу' : 'Отдаёт шлюзу'} delay={0.6}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Laptop aria-hidden className="size-7 shrink-0" strokeWidth={1.75} />
            <span aria-hidden className={cx('h-0 w-10 border-t-2 sm:w-20', works ? 'border-ok' : 'border-dashed border-bad')} />
            <HandIcon aria-hidden className={cx('size-7 shrink-0', !works && 'text-ink-3')} strokeWidth={1.75} />
            <AddressChip ip={hand === 'neighbour' ? target.ip : GATEWAY} />
            <span className={cx('inline-flex items-center gap-1.5 font-semibold', works ? 'text-ok' : 'text-bad')}>
              {works ? <Check aria-hidden className="size-4.5" /> : <X aria-hidden className="size-4.5" />}
              {works ? 'отдал' : hand === 'nobody' ? 'шлюз тоже чужой' : 'никто не отозвался'}
            </span>
          </div>
        </Step>
      </ol>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {told(decision, target, mask)}
      </p>
    </div>
  )
}
