import { useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Check, HeartPulse, Minus, PanelsTopLeft, SquareTerminal, User, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Rich, Segmented, type SegmentedOption } from '@/shared/ui'
import { address, publish, reply, START, stuckAt, told, VISITORS, walk, type Door, type Left, type Listen, type Right, type Setup, type Step, type Who } from './logic'

const mono = <T extends string>(value: T, text: string = value): SegmentedOption<T> => ({ value, label: <span className="font-mono text-[14px]">{text}</span> })
const LEFT: SegmentedOption<Left>[] = [mono('8080'), mono('80'), mono('self', '127.0.0.1:8080'), { value: 'none', label: 'нет' }]
const RIGHT: SegmentedOption<Right>[] = [mono('8080'), mono('80')]
const LISTEN: SegmentedOption<Listen>[] = [mono('127.0.0.1'), mono('0.0.0.0')]
const ICON: Record<Who, LucideIcon> = { buyer: User, server: SquareTerminal, neighbour: PanelsTopLeft, health: HeartPulse }

function Choice<T extends string>({ title, options, value, onChange }: { title: string; options: SegmentedOption<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <div>
      <p className="mb-1 text-[15px] font-medium">{title}</p>
      <Segmented label={title} options={options} value={value} onChange={onChange} />
    </div>
  )
}

/** Кусок команды, который только что поменяли, на миг загорается. */
const Fresh = ({ children }: { children: string }) => (
  <motion.span key={children} initial={{ color: '#ffd21e' }} animate={{ color: '#ffffff' }} transition={{ duration: 0.8 }}>
    {children}
  </motion.span>
)

const MARK: Record<Step, { Icon: LucideIcon; look: string; word: string }> = {
  pass: { Icon: Check, look: 'bg-ok text-white', word: 'прошёл' },
  stuck: { Icon: X, look: 'bg-bad text-white', word: 'застрял здесь' },
  aside: { Icon: Minus, look: 'bg-ink/8 text-ink-3', word: 'идёт мимо' },
  unseen: { Icon: Minus, look: 'bg-ink/8 text-ink-3', word: 'не дошёл' },
}
/** Дверь по пути гостя: провод к ней и отметка, пустила ли она. */
function DoorLine({ step, at, children }: { step: Step; at: number; children: ReactNode }) {
  const { Icon, look, word } = MARK[step]
  const seen = step === 'pass' || step === 'stuck'
  return (
    <div className="relative flex items-center gap-2.5 pt-3">
      <span aria-hidden className="absolute top-0 left-[11px] h-3 w-0.5 bg-line" />
      {seen && <motion.span aria-hidden initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: at * 0.2, duration: 0.18 }} className={cx('absolute top-0 left-[11px] h-3 w-0.5 origin-top', step === 'pass' ? 'bg-ok' : 'bg-bad')} />}
      <motion.span initial={{ scale: seen ? 0.4 : 1 }} animate={{ scale: 1 }} transition={{ delay: seen ? at * 0.2 + 0.12 : 0, duration: 0.16 }} className={cx('grid size-6 shrink-0 place-items-center rounded-full', look)}>
        <Icon aria-label={word} className="size-3.5" strokeWidth={3} />
      </motion.span>
      <p className={cx('min-w-0 text-[15px] leading-snug', !seen && 'text-ink-3')}>
        {children}
        {!seen && <span className="text-ink-3">, {word}</span>}
      </p>
    </div>
  )
}

const Port = ({ children }: { children: string }) => <b className="font-mono text-[14px] font-semibold">{children}</b>

/** Проброс порта: ученик меняет команду и смотрит, до какой двери доходит каждый гость. */
export default function PortMap() {
  const [setup, setSetup] = useState<Setup>(START)
  const [who, setWho] = useState<Who>('buyer')
  const steps = walk(setup, who)
  const visitor = VISITORS.find(({ id }) => id === who)!
  const ok = stuckAt(setup, who) === null
  const Guest = ICON[who]
  const door = (name: Door) => ({ step: steps[name], at: name === 'server' ? 0 : name === 'container' ? 1 : 2 })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <Choice title="Слева, порт сервера" options={LEFT} value={setup.left} onChange={(left) => setSetup({ ...setup, left })} />
        <Choice title="Справа, порт контейнера" options={RIGHT} value={setup.right} onChange={(right) => setSetup({ ...setup, right })} />
        <Choice title="Программа слушает" options={LISTEN} value={setup.listen} onChange={(listen) => setSetup({ ...setup, listen })} />
      </div>
      <p className="rounded-lg bg-ink px-4 py-2 font-mono text-[14px] leading-6 [overflow-wrap:anywhere] text-white">
        <span className="text-steel">$</span> docker run -d --name api {publish(setup) && <Fresh key={publish(setup)}>{`${publish(setup)} `}</Fresh>}
        <Fresh key={setup.listen}>{`-e HOST=${setup.listen}`}</Fresh> api:1.4.2
      </p>

      <div className="grid gap-x-6 gap-y-3 min-[680px]:grid-cols-[minmax(0,250px)_minmax(0,1fr)]">
        <ul aria-label="Кто стучится" className="grid content-start gap-1.5 max-[679px]:grid-cols-2 min-[680px]:row-span-2">
          {VISITORS.map(({ id, name, from }) => {
            const reached = stuckAt(setup, id) === null
            const Icon = reached ? Check : X
            return (
              <li key={id}>
                <button type="button" aria-pressed={id === who} onClick={() => setWho(id)} className={cx('flex h-full w-full items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors duration-150', id === who ? 'border-ink ring-1 ring-ink ring-inset' : 'border-line hover:border-ink-3 hover:bg-sunken')}>
                  <span className="min-w-0 flex-1 text-[15px] leading-snug">
                    <span className="font-semibold">{name}</span>
                    <span className="block text-sm text-ink-2">{from}</span>
                  </span>
                  <Icon aria-label={reached ? 'дошёл' : 'не дошёл'} className={cx('size-5 shrink-0', reached ? 'text-ok' : 'text-bad')} strokeWidth={2.5} />
                </button>
              </li>
            )
          })}
        </ul>

        {/* Ключ заставляет дорогу пройти заново после каждой правки. */}
        <div key={`${who} ${publish(setup)} ${setup.listen}`} className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2.5 text-[15px]">
            <Guest aria-hidden className="size-6 shrink-0" strokeWidth={1.75} />
            <span className="font-semibold">{visitor.name}</span>
            <span className="font-mono text-[14px] [overflow-wrap:anywhere] text-ink-2">{address(setup, who)}</span>
          </p>
          <div className="mt-1 rounded-xl border-2 border-ink-3 bg-sunken px-3 pb-3">
            <p className="float-right pt-2 pl-2 text-sm text-ink-2">Сервер shop-1</p>
            <DoorLine {...door('server')}>{setup.left === 'none' ? 'порт наружу не открыт' : setup.left === 'self' ? <><Port>8080</Port> открыт только серверу</> : <><Port>{setup.left}</Port> открыт всем</>}</DoorLine>
            <div className="mt-2.5 rounded-lg border-2 border-lan bg-paper px-3 pb-3">
              <p className="float-right pt-2 pl-2 text-sm text-lan">Контейнер api</p>
              <DoorLine {...door('container')}>
                {who === 'neighbour' ? <Port>8080</Port> : setup.left === 'none' ? 'дверь никуда не ведёт' : <><Port>{setup.right}</Port>, сюда ведёт проброс</>}
              </DoorLine>
              <DoorLine {...door('program')}>
                программа на <Port>{`${setup.listen}:8080`}</Port>
              </DoorLine>
            </div>
          </div>
        </div>

        {/* Итог стоит вне ключа: иначе программа чтения с экрана не заметит, что он сменился. */}
        <div role="status" className="space-y-1 min-[680px]:col-start-2">
          <p className={cx('flex items-start gap-2 font-mono text-[14px] leading-6 [overflow-wrap:anywhere]', ok ? 'text-ok' : 'text-bad')}>
            {ok ? <Check aria-hidden className="mt-1 size-4 shrink-0" strokeWidth={2.5} /> : <X aria-hidden className="mt-1 size-4 shrink-0" strokeWidth={2.5} />}
            {reply(setup, who)}
          </p>
          <p className="min-h-[4.8em] max-w-[68ch] text-[16px]">
            <Rich text={told(setup, who)} />
          </p>
        </div>
      </div>
    </div>
  )
}
