import { useId, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Dices, Send } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button } from '@/shared/ui'
import { holes, PIECES, resent, rounds, send } from './logic'

/** Одна попытка на экране, секунды. */
const TRY = 0.6

const plural = (count: number, one: string, few: string, many: string) => {
  const tens = count % 100
  const last = count % 10
  if (tens > 10 && tens < 20) return `${count} ${many}`
  return `${count} ${last === 1 ? one : last >= 2 && last <= 4 ? few : many}`
}

/** Что оказалось у получателя: куски на своих местах, под каждым - как он дошёл. */
function Received({ attempts, start }: { attempts: (number | null)[]; start: number }) {
  const still = useReducedMotion()
  return (
    <ol className="mt-2 grid grid-cols-4 gap-1.5 @3xl:grid-cols-8">
      {PIECES.map((piece, index) => {
        const attempt = attempts[index]!
        const lost = attempt === null
        return (
          <li key={piece} className="min-w-0 text-center">
            <span className="grid h-9 place-items-center rounded-md border border-dashed border-steel">
              <motion.span
                initial={still ? false : { opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: start + (lost ? 0 : attempt - 1) * TRY + index * 0.04, duration: 0.25 }}
                className={cx('grid size-full place-items-center rounded-md text-[14px] font-medium', lost ? 'bg-bad-soft text-bad' : attempt > 1 ? 'bg-tape-soft' : 'bg-lan-soft')}
              >
                {lost ? '…' : piece}
              </motion.span>
            </span>
            <span className={cx('text-[13px]', lost ? 'text-bad' : 'text-ink-2')}>{lost ? 'пропал' : attempt === 1 ? 'сразу' : `с ${attempt}-го раза`}</span>
          </li>
        )
      })}
    </ol>
  )
}

/** Одно письмо по одной и той же плохой дороге: слева направо куски, сверху TCP, снизу UDP. */
export default function TcpUdp() {
  const slider = useId()
  const [loss, setLoss] = useState(25)
  // С этого зерна при 25 % пропадают время и число договоров: сразу видно, чем плоха дыра.
  const [seed, setSeed] = useState(18)
  const [shot, setShot] = useState(0)
  const sending = send(loss, seed)
  const lost = holes(sending)
  const repeats = resent(sending)

  return (
    <div className="@container space-y-4">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3 text-[15px]">
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor={slider} className="flex justify-between gap-3 font-medium">
            Теряется по дороге
            <span className="tabular-nums">{loss} %</span>
          </label>
          <input id={slider} type="range" min={0} max={50} step={5} value={loss} onChange={(event) => setLoss(Number(event.target.value))} className="mt-1 h-8 w-full cursor-pointer accent-ink" />
        </div>
        <Button look="primary" onClick={() => setShot(shot + 1)}>
          <Send aria-hidden className="size-4" />
          Отправить
        </Button>
        <Button
          onClick={() => {
            setSeed(seed + 1)
            setShot(shot + 1)
          }}
        >
          <Dices aria-hidden className="size-4" />
          Другая попытка
        </Button>
      </div>

      <section>
        <h4 className="flex flex-wrap justify-between gap-x-4 text-[16px] font-semibold">
          TCP <span className="text-[15px] font-normal text-ink-2">рукопожатие и {plural(rounds(sending), 'отправка', 'отправки', 'отправок')}</span>
        </h4>
        {/* UDP начинает сразу, TCP сначала здоровается. */}
        <Received key={shot} attempts={sending.tcp} start={TRY} />
      </section>
      <section>
        <h4 className="flex flex-wrap justify-between gap-x-4 text-[16px] font-semibold">
          UDP <span className="text-[15px] font-normal text-ink-2">одна отправка, без рукопожатия</span>
        </h4>
        <Received key={shot} attempts={sending.udp.map((arrived) => (arrived ? 1 : null))} start={0} />
      </section>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {lost === 0
          ? 'В этот раз ничего не потерялось. Письмо целое у обоих, только TCP сначала поздоровался. Прибавь потерь или попробуй ещё раз.'
          : `По UDP дошло ${PIECES.length - lost} из ${PIECES.length}, и пропажу никто не заметил. TCP не дождался подтверждений и сделал ${plural(repeats, 'повтор', 'повтора', 'повторов')}: письмо целое, но пришлось подождать.`}
      </p>
    </div>
  )
}
