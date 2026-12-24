import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Hourglass, Lock, Server, SquareTerminal, User, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Rich, Segmented } from '@/shared/ui'
import { ANSWER, passes, reach, RULE, SOCKET, verdict, VISITORS, type Bind, type Reach, type Wall, type Who } from './logic'

const BINDS: { value: Bind; label: string }[] = [
  { value: 'none', label: 'не запущена' },
  { value: 'local', label: '127.0.0.1' },
  { value: 'all', label: '0.0.0.0' },
]
const WALLS: { value: Wall; label: string }[] = [
  { value: 'everyone', label: 'всех' },
  { value: 'neighbors', label: 'соседей' },
  { value: 'nobody', label: 'никого' },
]

const LOOK: Record<Who, { Icon: LucideIcon; line: string; row: string }> = {
  buyer: { Icon: User, line: 'bg-wan', row: 'row-start-2' },
  neighbor: { Icon: Server, line: 'bg-ink-3', row: 'row-start-3' },
  self: { Icon: SquareTerminal, line: 'bg-ink-3', row: 'row-start-4' },
}
const MARK: Record<Reach, { Icon: LucideIcon; tone: string }> = {
  ok: { Icon: Check, tone: 'text-ok' },
  refused: { Icon: X, tone: 'text-bad' },
  timeout: { Icon: Hourglass, tone: 'text-bad' },
}

/** Ширина двора за стеной: на неё опираются и колонки сцены, и место, где кончается дорожка. */
const YARD = 'max(122px, 34%)'
/** Где остановилась посылка, считая от правого края: у стены, во дворе или у самой программы. */
const STOP: Record<Reach, string> = { timeout: `calc(${YARD} + 20px)`, refused: `calc(${YARD} - 14px)`, ok: `calc(${YARD} - 30px)` }

function Lane({ who, bind, wall }: { who: Who; bind: Bind; wall: Wall }) {
  const { name, from } = VISITORS.find(({ id }) => id === who)!
  const { Icon, line, row } = LOOK[who]
  const result = reach(who, bind, wall)
  const { Icon: Mark, tone } = MARK[result]
  const { text, when } = ANSWER[result]
  const inside = who === 'self'
  return (
    <>
      <div className={cx('col-start-1 flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 self-stretch px-3 pt-2 pb-7.5', row, inside && 'col-end-3 bg-ground')}>
        <p>
          <Icon aria-hidden className="mr-1.5 inline size-4.5 align-[-3px]" strokeWidth={1.9} />
          <b className="text-[15px] font-semibold">{name}</b> <span className="text-[14px] whitespace-nowrap text-ink-2">{from}</span>
        </p>
        <motion.p key={`${bind}-${wall}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35, duration: 0.2 }} className="text-[14px]">
          <Mark aria-hidden className={cx('mr-1 inline size-4 align-[-3px] max-[479px]:hidden', tone)} strokeWidth={2.5} />
          <span className={cx('font-mono text-[13px] font-semibold whitespace-nowrap', tone)}>{text}</span>
          <span className="text-ink-2 max-[719px]:sr-only">, {when}</span>
        </motion.p>
      </div>
      {/* Дорожка идёт поверх всех колонок: улица, стена, двор. */}
      <div aria-hidden className={cx('pointer-events-none relative z-20 col-start-1 col-end-4 h-7.5 self-end', row)}>
        {!inside && (
          <span className="absolute inset-y-0.5 grid w-5 place-items-center text-white" style={{ right: YARD }}>
            {passes(who, wall) ? <span className="h-full w-full bg-paper" /> : <Lock className="size-4" strokeWidth={2.5} />}
          </span>
        )}
        <span className="absolute left-3 h-full" style={{ right: STOP[result] }}>
          <motion.span key={`line-${bind}-${wall}`} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.4, ease: 'easeOut' }} className={cx('absolute top-1/2 left-0 h-1 w-full origin-left -translate-y-1/2 rounded-full', line)} />
          <motion.span key={`dot-${bind}-${wall}`} initial={{ x: '0%', opacity: 1 }} animate={result === 'refused' ? { x: ['0%', '100%', '0%'], opacity: [1, 1, 0] } : { x: '100%', opacity: result === 'timeout' ? 0 : 1 }} transition={{ duration: result === 'refused' ? 0.7 : 0.45, ease: 'easeInOut' }} className="absolute inset-0">
            <span className={cx('absolute top-1/2 left-0 size-3.5 -translate-1/2 rounded-full border-2 border-paper', line)} />
          </motion.span>
          {result !== 'timeout' && (
            <motion.span key={`mark-${bind}-${wall}`} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.4, duration: 0.2 }} className={cx('absolute top-1/2 right-0 -mt-2.5 -mr-2.5 grid size-5 place-items-center rounded-full text-white', result === 'ok' ? 'bg-ok' : 'bg-bad')}>
              <Mark className="size-3.5" strokeWidth={3} />
            </motion.span>
          )}
        </span>
      </div>
    </>
  )
}

/** Окошко программы: на 127.0.0.1 выходит только во двор, на 0.0.0.0 тянется вдоль всей стены. */
function Program({ bind }: { bind: Bind }) {
  return (
    <motion.div layout transition={{ duration: 0.35 }} className={cx('z-10 col-start-3 my-2 mr-2 ml-7.5 grid min-w-0 place-content-center rounded-lg text-center leading-tight', bind === 'all' ? 'row-start-2 row-end-5' : 'row-start-4', bind === 'none' ? 'border-2 border-dashed border-steel text-ink-2' : 'bg-lan text-white')}>
      <motion.div layout="position">
        {bind === 'none' ? (
          <span className="text-[14px]">пусто</span>
        ) : (
          <>
            <span className="block text-[14px] font-semibold">программа</span>
            <span className="block font-mono text-[13px] min-[720px]:inline">{bind === 'all' ? '0.0.0.0' : '127.0.0.1'}</span>
            <span className="block font-mono text-[13px] min-[720px]:inline">:8080</span>
          </>
        )}
      </motion.div>
    </motion.div>
  )
}

const Reply = ({ command, answer, empty }: { command: string; answer: string | null; empty: string }) => (
  <>
    <p>
      <span className="text-steel">$ </span>
      {command}
    </p>
    <p className={answer ? undefined : 'text-steel'}>{answer ?? `# пусто: ${empty}`}</p>
  </>
)

/** Сцена из улицы, стены и сервера: ученик сажает программу за окошко и открывает или закрывает экран. */
export default function BindAddress() {
  const [bind, setBind] = useState<Bind>('local')
  const [wall, setWall] = useState<Wall>('everyone')
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <div>
          <p className="mb-1 text-[15px] font-medium">Программа ждёт на адресе</p>
          <Segmented label="Программа ждёт на адресе" options={BINDS} value={bind} onChange={setBind} />
        </div>
        <div>
          <p className="mb-1 text-[15px] font-medium">Экран пускает на порт 8080</p>
          <Segmented label="Экран пускает на порт 8080" options={WALLS} value={wall} onChange={setWall} />
        </div>
      </div>

      <div className="relative grid overflow-hidden rounded-xl border border-line" style={{ gridTemplateColumns: `minmax(0, 1fr) 20px ${YARD}` }}>
        <p className="px-3 pt-1.5 text-[14px] text-ink-2">Снаружи</p>
        <p className="col-start-3 bg-ground pt-1.5 pl-2.5 text-[14px] text-ink-2">
          Сервер <span className="font-mono text-[13px]">shop-1</span>
        </p>
        <span aria-hidden className="col-start-3 row-start-2 row-end-5 bg-ground" />
        <span aria-hidden className="col-start-2 row-start-1 row-end-4 bg-ink text-center">
          <span className="mt-2 inline-block text-[13px] leading-5 text-white [writing-mode:vertical-rl]">экран</span>
        </span>
        <Program bind={bind} />
        {VISITORS.map(({ id }) => (
          <Lane key={id} who={id} bind={bind} wall={wall} />
        ))}
      </div>

      <div className="grid gap-x-5 gap-y-3 min-[720px]:grid-cols-2">
        <div className="rounded-lg bg-ink px-4 py-2.5 font-mono text-[13px] leading-[21px] [overflow-wrap:anywhere] text-white">
          <Reply command="sudo ss -tlnp | grep 8080" answer={SOCKET[bind]} empty="порт никто не слушает" />
          <Reply command="sudo ufw status | grep 8080" answer={RULE[wall]} empty="порта в списке нет, он закрыт" />
        </div>
        <p role="status" className="min-h-[4.5em] text-[16px]">
          <Rich text={verdict(bind, wall)} />
        </p>
      </div>
    </div>
  )
}
