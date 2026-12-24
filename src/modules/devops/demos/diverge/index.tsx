import { useState } from 'react'
import { motion } from 'framer-motion'
import { Laptop, RotateCcw, Server } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich, Segmented } from '@/shared/ui'
import { COLUMNS, commit, fetch, known, pull, push, reach, START, type Commit, type Joining, type Who, type World } from './logic'

const x = (column: number) => ((column + 0.5) / COLUMNS) * 100
/** Верхняя и нижняя дорожка, пиксели от верха ряда. Над ними и под ними остаётся место для меток. */
const y = (lane: 0 | 1) => (lane === 0 ? 37 : 65)
const RADIUS = 14

/** Метка на коммите: main сверху, origin/main снизу. У края не вылезает наружу, а до дальней дорожки дотягивается чертой. */
function Mark({ text, at, below, half }: { text: string; at: Commit; below?: boolean; half: number }) {
  const far = at.lane === (below ? 0 : 1)
  return (
    <>
      {far && <span aria-hidden className="absolute w-px bg-ink-3" style={{ left: `${x(at.column)}%`, ...(below ? { top: y(0) + RADIUS, bottom: 20 } : { top: 20, height: y(1) - RADIUS - 20 }) }} />}
      <motion.span layout transition={{ duration: 0.35 }} className={cx('absolute flex justify-center', below ? 'bottom-0' : 'top-0')} style={{ left: `clamp(0px, calc(${x(at.column)}% - ${half}px), calc(100% - ${half * 2}px))`, width: half * 2 }}>
        <span className={cx('rounded px-1.5 font-mono text-[13px] leading-5', below ? 'border border-ink-3 bg-paper text-ink-2' : 'bg-ink text-white')}>{text}</span>
      </motion.span>
    </>
  )
}

/** Коммиты, которые есть в этом месте. Колонка - время, поэтому один и тот же коммит везде стоит в одной колонке. */
function Graph({ commits, main, origin, label }: { commits: Commit[]; main: Commit; origin?: Commit; label: string }) {
  const here = new Map(commits.map((item) => [item.id, item]))
  return (
    <div role="img" aria-label={`${label}: ${commits.map((item) => item.name).join(', ')}. main на ${main.name}${origin ? `, origin/main на ${origin.name}` : ''}`} className="relative" style={{ height: origin ? 102 : 80 }}>
      <svg aria-hidden viewBox={`0 0 100 ${origin ? 102 : 80}`} preserveAspectRatio="none" className="absolute inset-0 size-full">
        {commits.flatMap((item) =>
          item.parents.flatMap((id) => {
            const parent = here.get(id)
            return parent ? [<motion.line key={`${item.id} ${id}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} x1={x(parent.column)} y1={y(parent.lane)} x2={x(item.column)} y2={y(item.lane)} stroke="var(--color-steel)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />] : []
          }),
        )}
      </svg>
      {commits.map((item) => (
        <motion.span
          key={item.id}
          title={item.id}
          initial={{ scale: 0.3, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25 }}
          className={cx('absolute -mt-[14px] -ml-[14px] grid size-7 place-items-center rounded-full border-2 text-[13px] font-semibold', item.by === 'you' ? 'border-ink bg-ink text-white' : item.by === 'ilya' ? 'border-ink bg-paper' : 'border-steel bg-sunken text-ink-2')}
          style={{ left: `${x(item.column)}%`, top: y(item.lane) }}
        >
          {item.name}
        </motion.span>
      ))}
      <Mark text="main" at={main} half={24} />
      {origin && <Mark text="origin/main" at={origin} half={50} below />}
    </div>
  )
}

/** Ты, Илья и сервер: каждый делает commit, push, fetch и pull, а картинка показывает, у кого что лежит. */
export default function Diverge() {
  const [world, setWorld] = useState<World>(START)
  const [joining, setJoining] = useState<Joining>('merge')
  const at = (id: string) => world.commits[id]!
  const list = (ids: Set<string>) => [...ids].map(at).sort((a, b) => a.column - b.column)
  const answered = world.last && world.last.out.length > 0

  const row = (who: Who, title: string) => (
    <div className="grid gap-x-4 gap-y-2.5 min-[720px]:grid-cols-[250px_minmax(0,1fr)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 self-center">
        <h4 className="flex items-center gap-2 text-[15px] font-semibold min-[720px]:w-full">
          <Laptop aria-hidden className="size-4.5 text-ink-2" />
          {title}
        </h4>
        <div className="flex w-full gap-1.5">
          {([['commit', commit], ['push', push], ['fetch', fetch], ['pull', (now: World, by: Who) => pull(now, by, joining)]] as const).map(([name, act]) => (
            <Button key={name} size="sm" className="min-h-9 grow px-2 font-mono text-[14px]" aria-label={`${title}: git ${name}`} onClick={() => setWorld(act(world, who))}>
              {name}
            </Button>
          ))}
        </div>
      </div>
      <Graph label={title} commits={list(known(world, who))} main={at(world.copies[who].main)} origin={at(world.copies[who].origin)} />
    </div>
  )

  return (
    <div className="space-y-3">
      <div className="divide-y divide-line border-b border-line [&>*]:py-1.5 [&>*:first-child]:pt-0">
        {row('you', 'Твой ноутбук')}
        <div className="grid gap-x-4 gap-y-2.5 min-[720px]:grid-cols-[250px_minmax(0,1fr)]">
          <h4 className="flex items-center gap-2 self-center text-[15px] font-semibold">
            <Server aria-hidden className="size-4.5 text-ink-2" />
            Общий сервер, origin
          </h4>
          <Graph label="Общий сервер" commits={list(reach(world.commits, world.server))} main={at(world.server)} />
        </div>
        {row('ilya', 'Ноутбук Ильи')}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px]">
        <span className="font-medium">pull соединяет</span>
        <Segmented label="pull соединяет" options={[{ value: 'merge', label: 'слиянием' }, { value: 'rebase', label: 'через rebase' }]} value={joining} onChange={setJoining} />
        <Button look="ghost" size="sm" className="min-h-9" onClick={() => setWorld(START)} disabled={world === START}>
          <RotateCcw aria-hidden className="size-4" />
          Сначала
        </Button>
      </div>

      <div className="grid gap-x-6 gap-y-2 min-[720px]:grid-cols-2">
        <p role="status" className="text-[16px] max-[719px]:order-1 min-[720px]:min-h-[4.8em]">
          <Rich text={world.told} />
        </p>
        <div className="self-start rounded-lg bg-ink px-4 py-2.5 font-mono text-[13px] leading-[22px] [overflow-wrap:anywhere] whitespace-pre-wrap text-white max-[719px]:order-2">
          {world.last ? (
            <>
              <p>
                <span className="text-steel">{world.last.who === 'you' ? 'ты $' : 'илья $'}</span> {world.last.line}
              </p>
              {world.last.out.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {!answered && <p className="font-sans text-[14px] text-steel">Ответа нет.</p>}
            </>
          ) : (
            <p className="font-sans text-[14px] text-steel">Здесь будет ответ Git.</p>
          )}
        </div>
      </div>
    </div>
  )
}
