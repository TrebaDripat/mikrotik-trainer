import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Check, Globe, Laptop, Mail, RotateCcw, Router, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Rich } from '@/shared/ui'
import { classify, EVENTS, isStranger, remember, type Conn, type State } from './logic'

const STATES: readonly { id: State; hint: string }[] = [
  { id: 'new', hint: 'начало разговора' },
  { id: 'established', hint: 'ответ, разговор идёт' },
  { id: 'related', hint: 'родня открытому' },
  { id: 'invalid', hint: 'обрывок' },
]

/** Почему выбранное состояние не подходит. */
const NOT: Record<State, string> = {
  new: 'Новый — это просьба начать разговор, о котором роутер ещё не знает.',
  established: 'Для этого в таблице должна быть строка с теми же адресами и портами. Посмотри, есть ли она.',
  related: 'Родня бывает только у открытого разговора, в котором о второй сессии договорились.',
  invalid: 'Обрывок — это ответ без вопроса. Здесь начало понятно.',
}

const tables: Conn[][] = EVENTS.reduce<Conn[][]>((all, event) => [...all, remember(all.at(-1)!, event.packet)], [[]])

/** Лента пакетов: ученик называет состояние, рядом растёт таблица соединений. */
export default function ConnState() {
  const still = useReducedMotion()
  const [at, setAt] = useState(0)
  const [guess, setGuess] = useState<State | null>(null)
  const event = EVENTS[at]!
  const state = classify(tables[at]!, event.packet)
  const solved = guess === state
  const table = tables[solved ? at + 1 : at]!
  const inside = event.packet.from.startsWith('192.168.')
  const dropped = state === 'invalid' || isStranger(state, event.packet)
  const last = at === EVENTS.length - 1

  const go = (next: number) => {
    setAt(next)
    setGuess(null)
  }

  // Конверт ждёт у роутера, пока состояние не названо, потом идёт дальше или пропадает.
  const start = inside ? '0%' : '100%'
  const end = !solved || dropped ? '50%' : inside ? '100%' : '0%'

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap gap-1.5" aria-label="Пройденные пакеты">
        {EVENTS.map((item, index) => {
          const known = index < at || (index === at && solved)
          return (
            <li key={item.id} aria-current={index === at ? 'step' : undefined} className={cx('rounded-md border px-2 py-0.5 text-[13px]', index === at ? 'border-ink font-semibold' : 'border-line text-ink-2')}>
              {index + 1}. {known ? classify(tables[index]!, item.packet) : '?'}
            </li>
          )
        })}
      </ol>

      <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-2 text-center text-[13px]">
        <span><Laptop aria-hidden className="mx-auto size-7" strokeWidth={1.75} />Ноутбук</span>
        <span aria-hidden className="h-1 rounded-full bg-lan" />
        <span><Router aria-hidden className="mx-auto size-7" strokeWidth={1.75} />Роутер</span>
        <span aria-hidden className="h-1 rounded-full bg-wan" />
        <span><Globe aria-hidden className="mx-auto size-7" strokeWidth={1.75} />Интернет</span>
        <div aria-hidden className="relative col-span-5 mx-8 h-7">
          <motion.div key={event.id} className="absolute" initial={{ left: start }} animate={{ left: end, opacity: solved && dropped ? 0.35 : 1 }} transition={{ duration: still ? 0 : 0.6, ease: 'easeInOut' }}>
            <span className={cx('-ml-3.5 grid size-7 place-items-center rounded-md text-white', solved && dropped ? 'bg-bad' : 'bg-ink')}>{solved && dropped ? <X className="size-4" /> : <Mail className="size-4" />}</span>
          </motion.div>
        </div>
      </div>

      <div className="grid gap-5 min-[720px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <h4 className="text-[16px] font-semibold">{event.title}</h4>
          <p className="mt-1 text-[15px]">{event.text}</p>
          <p className="mt-1 font-mono text-[13px] text-ink-2">
            {event.packet.from} → <span className="inline-block">{event.packet.to}</span>
          </p>
          <div role="group" aria-label="Какое состояние у пакета" className="mt-3 grid grid-cols-2 gap-1.5">
            {STATES.map((item) => {
              const chosen = guess === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={chosen}
                  disabled={solved && !chosen}
                  onClick={() => setGuess(item.id)}
                  className={cx('rounded-lg border px-2.5 py-1.5 text-left transition-colors duration-150 disabled:opacity-50', !chosen && 'border-line hover:border-ink-3 hover:bg-sunken', chosen && (solved ? 'border-ok bg-ok-soft' : 'border-bad bg-bad-soft'))}
                >
                  <span className="flex items-center gap-1.5 font-mono text-[14px] font-semibold">
                    {chosen && (solved ? <Check aria-hidden className="size-4 text-ok" /> : <X aria-hidden className="size-4 text-bad" />)}
                    {item.id}
                  </span>
                  <span className="block text-[13px] leading-snug text-ink-2">{item.hint}</span>
                </button>
              )
            })}
          </div>
        </div>

        <section aria-label="Таблица соединений">
          <h4 className="text-[15px] font-semibold">Таблица соединений</h4>
          <table className="mt-1.5 w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-sm text-ink-2">
                <th scope="col" className="py-1 pr-2 font-medium">Кто начал и с кем</th>
                <th scope="col" className="py-1 font-medium">Что известно</th>
              </tr>
            </thead>
            <tbody>
              {table.map((conn) => (
                <motion.tr key={conn.from} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} className="border-b border-line align-top">
                  <td className="py-1.5 pr-2 font-mono text-[13px]">
                    {conn.from}
                    <br />→ {conn.to}
                  </td>
                  <td className="py-1.5 text-[13px]">{conn.related ? 'вторая сессия' : conn.replied ? 'ответ был' : 'ждём ответа'}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
          {table.length === 0 && <p className="py-2 text-[15px] text-ink-2">Пусто: никто ещё ни с кем не говорил.</p>}
        </section>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <p role="status" className="min-h-[3em] max-w-[62ch] flex-1 basis-72 text-[16px]">
          {guess === null ? 'Посмотри в таблицу и скажи, что это за пакет.' : solved ? <><b className="font-semibold">Верно.</b> <Rich text={event.why} /></> : <><b className="font-semibold">Не то.</b> {NOT[guess]}</>}
        </p>
        {solved && (
          <Button look={last ? 'secondary' : 'primary'} onClick={() => go(last ? 0 : at + 1)}>
            {last ? <RotateCcw aria-hidden className="size-4" /> : <ArrowRight aria-hidden className="size-4" />}
            {last ? 'Сначала' : 'Следующий пакет'}
          </Button>
        )}
      </div>
    </div>
  )
}
