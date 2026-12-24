import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Database, PanelsTopLeft, Repeat, Server, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Rich, Segmented, Tape } from '@/shared/ui'
import { ask, BOXES, netsOf, PLANS, type Answer, type Box, type Name, type Net, type PlanId } from './logic'

const LOOK: Record<Box, { Icon: LucideIcon; tone: string }> = {
  web: { Icon: PanelsTopLeft, tone: 'border-office text-office' },
  api: { Icon: Server, tone: 'border-lan text-lan' },
  db: { Icon: Database, tone: 'border-guest text-guest' },
}
const mono = <T extends string>(value: T) => ({ value, label: <span className="font-mono text-[14px]">{value}</span> })
/** Доля ширины картинки: три контейнера стоят тремя равными столбцами. */
const share = (columns: number) => `${(columns * 100) / BOXES.length}%`

/** Сеть - рамка вокруг своих жильцов. При смене устройства она переезжает, а контейнеры стоят на месте. */
function Zone({ net, second, pair }: { net: Net; second: boolean; pair: boolean }) {
  const living = BOXES.flatMap((box, index) => (net.hosts[box] ? [index] : []))
  // Рамки сдвинуты по высоте, чтобы у общего контейнера были видны обе.
  const place = { left: share(living[0]!), right: share(BOXES.length - 1 - living.at(-1)!), top: second ? 18 : 0, bottom: pair && !second ? 18 : 0 }
  return (
    <motion.div
      aria-hidden
      initial={{ opacity: 0, ...place }}
      animate={{ opacity: 1, ...place }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      className={cx('absolute rounded-xl border-2 border-ink-3 bg-ink/4', !net.names && 'border-dashed')}
    >
      <p className={cx('absolute px-2.5 text-sm whitespace-nowrap', second ? 'right-0 bottom-1' : 'top-1 left-0')}>
        <b className="font-mono font-semibold">{net.name}</b> {!pair && <span className="text-ink-2">{net.names ? 'имена знает' : 'имён не знает'}</span>}
      </p>
    </motion.div>
  )
}

/** Дорога от того, кто спросил, к тому, кого назвали: зелёная до конца или обрыв посередине. */
function Road({ from, name, kind }: { from: Box; name: Name; kind: Answer['kind'] }) {
  const start = BOXES.indexOf(from)
  if (name === 'localhost')
    return (
      <motion.span initial={{ opacity: 0, rotate: -120 }} animate={{ opacity: 1, rotate: 0 }} transition={{ duration: 0.4 }} style={{ left: share(start + 0.5) }} className="absolute top-1 -ml-3 grid size-6 place-items-center rounded-full bg-ink text-white">
        <Repeat className="size-3.5" strokeWidth={2.5} />
      </motion.span>
    )
  const found = kind === 'found'
  const end = start + (BOXES.indexOf(name) - start) * (found ? 1 : 0.5)
  const Icon = found ? Check : X
  return (
    <>
      <motion.span
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.35 }}
        style={{ left: share(Math.min(start, end) + 0.5), width: share(Math.abs(end - start)), originX: end > start ? 0 : 1 }}
        className={cx('absolute top-3.5 h-1 rounded-full', found ? 'bg-ok' : 'bg-bad')}
      />
      <motion.span initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.3, duration: 0.18 }} style={{ left: share(end + 0.5) }} className={cx('absolute top-1 -ml-3 grid size-6 place-items-center rounded-full text-white', found ? 'bg-ok' : 'bg-bad')}>
        <Icon className="size-3.5" strokeWidth={3} />
      </motion.span>
    </>
  )
}

/** Три контейнера и сети вокруг них: ученик расселяет их и спрашивает имена. */
export default function ContainerDns() {
  const [plan, setPlan] = useState<PlanId>('default')
  const [from, setFrom] = useState<Box>('api')
  const [name, setName] = useState<Name>('db')
  const nets = netsOf(plan)
  const answer = ask(plan, from, name)
  const chooseFrom = (box: Box) => {
    setFrom(box)
    if (name === box) setName(from)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-6 gap-y-3 text-[15px]">
        <div>
          <p className="mb-1 font-medium">Где живут</p>
          <Segmented label="Где живут контейнеры" options={PLANS.map(({ id, title }) => ({ value: id, label: title }))} value={plan} onChange={setPlan} />
        </div>
        <div>
          <p className="mb-1 font-medium">Кто спрашивает</p>
          <Segmented label="Кто спрашивает" options={BOXES.map(mono)} value={from} onChange={chooseFrom} />
        </div>
        <div>
          <p className="mb-1 font-medium">Какое имя</p>
          <Segmented label="Какое имя" options={[...BOXES.filter((box) => box !== from), 'localhost' as const].map((id) => mono<Name>(id))} value={name} onChange={setName} />
        </div>
      </div>

      <div className="relative pt-10 pb-8">
        <AnimatePresence initial={false}>
          {nets.map((net, index) => (
            <Zone key={index} net={net} second={index === 1} pair={nets.length > 1} />
          ))}
        </AnimatePresence>
        <ul className="relative grid grid-cols-3" aria-label="Контейнеры">
          {BOXES.map((box) => {
            const { Icon, tone } = LOOK[box]
            const asks = box === from
            return (
              <li key={box} className="flex min-w-0 px-1.5 sm:px-4">
                <div className={cx('relative flex min-h-[118px] w-full flex-col items-center rounded-lg border-2 bg-paper pt-4 pb-2', tone)}>
                  {asks && <Tape className="absolute -top-3 text-[13px]!">спрашивает</Tape>}
                  <Icon aria-hidden className="size-6" strokeWidth={1.75} />
                  <p className="font-mono font-semibold">{box}</p>
                  {nets.map(({ name: net, hosts }) => hosts[box] && <p key={net} className="font-mono text-[13px] text-ink-2">{hosts[box]}</p>)}
                </div>
              </li>
            )
          })}
        </ul>
        <div aria-hidden className="relative h-8">
          <Road key={`${plan} ${from} ${name}`} from={from} name={name} kind={answer.kind} />
        </div>
      </div>

      <div className="rounded-lg bg-ink px-4 py-2 font-mono text-[14px] leading-6 text-white">
        <p className="[overflow-wrap:anywhere]">
          <span className="text-steel">$</span> {answer.command}
        </p>
        <p className="whitespace-pre">{answer.line ?? <span className="text-steel">(пусто, код выхода 2)</span>}</p>
      </div>
      <p role="status" className="min-h-[3.2em] max-w-[72ch] text-[16px]">
        <Rich text={answer.say} />
      </p>
    </div>
  )
}
