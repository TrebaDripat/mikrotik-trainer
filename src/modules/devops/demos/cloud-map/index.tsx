import { useState } from 'react'
import { motion } from 'framer-motion'
import { Cloud, Database, Handshake, Image, Mail, Server, UserRound, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Rich, Segmented } from '@/shared/ui'
import { CHORES, ownerOf, PARTS, told, workOf, type Owner, type PartId } from './logic'

const PART: Record<PartId, { icon: LucideIcon; colour: string }> = {
  app: { icon: Server, colour: 'text-lan' },
  db: { icon: Database, colour: 'text-guest' },
  media: { icon: Image, colour: 'text-office' },
  queue: { icon: Mail, colour: 'text-ink-2' },
}
const LOOK: Record<Exclude<Owner, 'none'>, { word: string; icon: LucideIcon; className: string }> = {
  you: { word: 'ты', icon: UserRound, className: 'bg-ink text-white' },
  cloud: { word: 'облако', icon: Cloud, className: 'bg-sunken text-ink-2 ring-1 ring-line ring-inset' },
  both: { word: 'вместе', icon: Handshake, className: 'bg-paper text-ink ring-2 ring-ink ring-inset' },
}
const WHO = [
  { value: 'you', label: 'ты' },
  { value: 'cloud', label: 'облако' },
] satisfies { value: 'you' | 'cloud'; label: string }[]

function Cell({ owner }: { owner: Owner }) {
  if (owner === 'none')
    return (
      <span className="grid h-9 place-items-center text-ink-3">
        <span aria-hidden>—</span>
        <span className="sr-only">не нужны</span>
      </span>
    )
  const { word, icon: Icon, className } = LOOK[owner]
  return (
    <motion.span key={owner} initial={{ opacity: 0.25, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25 }} className={cx('flex h-9 items-center justify-center gap-1.5 rounded-md text-[13px] font-medium @min-[620px]:text-[15px]', className)}>
      <Icon aria-hidden className="size-4 shrink-0 @max-[619px]:hidden" />
      {word}
    </motion.span>
  )
}

/** Магазин из четырёх частей: ученик решает, кто обслуживает каждую, и видит, какая работа осталась ему. */
export default function CloudMap() {
  const [ready, setReady] = useState<readonly PartId[]>([])
  const [last, setLast] = useState<PartId | null>(null)
  const { yours, shared } = workOf(ready)

  const choose = (id: PartId, who: 'you' | 'cloud') => {
    setReady(who === 'cloud' ? [...ready, id] : ready.filter((other) => other !== id))
    setLast(id)
  }

  return (
    <div className="@container space-y-3">
      {/* Колонки переключателей и таблицы под ними совпадают: видно, чья клетка поменялась. */}
      <div className="grid gap-y-2.5 @min-[620px]:grid-cols-[24%_repeat(4,19%)] @min-[620px]:items-end">
        <p className="text-[15px] text-ink-2">Кто обслуживает эту часть магазина?</p>
        {PARTS.map(({ id, name, own, ready: service }) => {
          const { icon: Icon, colour } = PART[id]
          const cloud = ready.includes(id)
          return (
            <div key={id} className="flex items-center justify-between gap-x-3 @min-[620px]:block @min-[620px]:text-center">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-semibold @min-[620px]:justify-center">
                  <Icon aria-hidden className={cx('size-5 shrink-0', colour)} />
                  <span className="font-mono text-[15px]">{name}</span>
                </p>
                <p className="text-[14px] leading-snug text-ink-2 @min-[620px]:min-h-[2.8em]">{cloud ? service : own}</p>
              </div>
              <Segmented label={`Кто обслуживает: ${name}`} options={WHO} value={cloud ? 'cloud' : 'you'} onChange={(who) => choose(id, who)} className="shrink-0 flex-nowrap! @min-[620px]:mt-1.5" />
            </div>
          )
        })}
      </div>

      <table className="w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-1">
        <caption className="sr-only">Какая работа за кем</caption>
        <colgroup>
          <col className="w-[30%] @min-[620px]:w-[24%]" />
        </colgroup>
        <thead className="@min-[620px]:sr-only">
          <tr>
            <th scope="col">
              <span className="sr-only">Работа</span>
            </th>
            {PARTS.map(({ id, name }) => (
              <th key={id} scope="col" className="pb-0.5 font-mono text-[13px] font-medium">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CHORES.map(({ id: chore, name }) => (
            <tr key={chore}>
              <th scope="row" className="pr-2 text-left text-[14px] leading-tight font-medium @min-[620px]:text-[15px]">
                {name}
              </th>
              {PARTS.map(({ id: part }) => (
                <td key={part} className="px-0.5 @min-[620px]:px-1">
                  <Cell owner={ownerOf(part, chore, ready.includes(part))} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[14px] text-ink-2">Прочерк — терять нечего: образ лежит в реестре, а сам заказ в базе.</p>

      <p role="status" className="min-h-[4.9em] max-w-[68ch] text-[16px]">
        <b className="font-semibold">
          За тобой {yours} {plural(yours, 'клетка', 'клетки', 'клеток')}
          {shared > 0 && `, ещё ${shared} пополам`}.
        </b>{' '}
        <Rich text={told(ready, last)} />
      </p>
    </div>
  )
}
