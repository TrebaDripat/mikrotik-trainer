import { memo, useState } from 'react'
import { motion } from 'framer-motion'
import { CircleCheck, Lightbulb, PhoneCall } from 'lucide-react'
import { cx } from '@/shared/cx'
import { workInfo } from '@/shared/devops/works'
import { plural } from '@/shared/plural'
import { Button, Panel } from '@/shared/ui'
import { useApp } from '@/store'
import { act, answer, clockAt, deedsOf, isBad, isSolved, lostBy, read, summaryOf, wait, wonText, worldAt, type Shift } from '../engine'
import { amount, bare, SIGNALS, span, tied } from '../scale'
import { call, setShift, SHIFTS } from '../shift'
import type { Incident } from '../types'
import { Actions, Changes, VERDICT } from './Actions'
import { Charts } from './Charts'
import { Questions, Story, Timeline } from './Debrief'
import { Logs } from './Logs'
import { QUIET, useArrival, Words } from './Words'

const orders = (count: number) => `${count.toLocaleString('ru-RU')} ${plural(count, 'заказ', 'заказа', 'заказов')}`

/** Подсказка одна на все смены: она про порядок, а не про ответ. */
const FIRST = [
  ['Что видят люди.', 'Открывается ли витрина, проходит ли заказ. Одна эта строчка отрезает половину магазина.'],
  ['Что меняли.', 'Сравни время правок с той минутой, где на графиках началась беда.'],
  ['Где началось раньше.', 'Веди указателем по графикам: чей сдвинулся первым, там и ищи. Остальные тянутся следом.'],
]

/** Число, которое меняется от минуты к минуте. */
const Figure = ({ title, value, note, bad = false }: { title: string; value: string; note?: string; bad?: boolean }) => (
  <div>
    <dt className="text-[14px] text-ink-2">{title}</dt>
    <dd>
      <motion.span key={value} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className={cx('block text-[26px] leading-tight font-semibold', bad && 'text-bad')}>
        {value}
      </motion.span>
      {note && <span className="block text-[14px] whitespace-nowrap text-ink-2">{note}</span>}
    </dd>
  </div>
)

interface ViewProps {
  incident: Incident
  shift: Shift
}

/*
 * Указатель на графиках меняет состояние экрана на каждый пиксель, а потери и итог считаются по всем минутам беды.
 * Поэтому всё, что от указателя не зависит, закрыто memo.
 */
const Alarm = memo(function Alarm({ incident, shift }: ViewProps) {
  const [hint, setHint] = useState(false)
  const work = workInfo(incident.id)
  const lost = lostBy(incident, shift.done, shift.now)
  const rate = incident.lost(shift.now, worldAt(shift.done, shift.now))
  const title = useArrival()
  // В первую смену подсказка просится под руку сама: жёлтое значит «нажми сюда».
  const first = useApp((s) => !SHIFTS.some((item) => s.worksDone[item.id]))
  return (
    <Panel aria-label="Оповещение" className="grid items-start gap-x-8 gap-y-3 p-4 min-[820px]:grid-cols-[minmax(0,1fr)_auto]">
      <div className="space-y-1">
        <p className="flex items-center gap-2 text-[15px] text-ink-2">
          <PhoneCall aria-hidden className="size-4 shrink-0" />
          {clockAt(incident, incident.alertAt)}, {work.kind === 'fix' && work.from}
        </p>
        <h2 ref={title} tabIndex={-1} className={cx('text-xl leading-snug font-semibold text-balance', QUIET)}>
          {work.kind === 'fix' && tied(work.text)}
        </h2>
        <p className="text-[15px]">
          <b className="font-semibold">Что видят люди.</b> <Words text={incident.people} />
        </p>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-7 gap-y-2 min-[820px]:flex-col">
        <dl className="flex gap-7">
          <Figure title="На часах" value={clockAt(incident, shift.now)} />
          <Figure title="Потеряно заказов" value={lost.toLocaleString('ru-RU')} note={rate > 0 ? (rate >= 1 ? `ещё ${Math.round(rate)} в минуту` : 'ещё теряем') : lost > 0 ? 'сейчас не теряем' : 'пока ни одного'} bad={rate > 0} />
        </dl>
        <div className="flex gap-1">
          <Button size="sm" className={cx('min-h-9', first && !hint && 'border-tape! bg-tape! hover:border-ink!')} aria-expanded={hint} onClick={() => setHint(!hint)}>
            <Lightbulb aria-hidden className="size-4" />С чего начать
          </Button>
          <Button look="ghost" size="sm" className="min-h-9" onClick={() => setShift(null)}>
            Отложить
          </Button>
        </div>
      </div>
      {hint && (
        <ol aria-label="С чего начать" className="grid gap-x-6 gap-y-2 rounded-lg bg-tape-soft px-4 py-3 text-[15px] leading-snug min-[820px]:col-span-2 min-[820px]:grid-cols-3">
          {FIRST.map(([title, text], index) => (
            <li key={title}>
              <b className="font-semibold">
                {index + 1}. {title}
              </b>{' '}
              {text}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
})

/** Работа вернулась: за сколько и чего это стоило. */
const Over = memo(function Over({ incident, shift }: ViewProps) {
  const { minutes, trouble, lost, wasted } = summaryOf(incident, shift)!
  const won = wonText(incident, shift)
  const title = useArrival()
  return (
    <Panel aria-label={won} className="flex items-center justify-between gap-x-8 gap-y-2 p-4 max-[699px]:flex-wrap">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <h2 ref={title} tabIndex={-1} className={cx('flex items-center gap-2.5 text-2xl leading-tight font-semibold', QUIET)}>
          <CircleCheck aria-hidden className="size-7 shrink-0 text-ok" />
          {won} за {span(minutes)}
        </h2>
        <p className="mt-1 text-[16px]">
          Вся беда длилась {span(trouble)}, {lost > 0 ? `потеряно ${orders(lost)}` : 'ни один заказ не потерян'}.{wasted > 0 && ` То, что не помогло, заняло ${span(wasted)}.`}
        </p>
      </motion.div>
      <div className="flex shrink-0 gap-1">
        <Button look="ghost" size="sm" className="min-h-9" onClick={() => call(incident.id)}>
          Начать заново
        </Button>
        <Button look="ghost" size="sm" className="min-h-9" onClick={() => setShift(null)}>
          К списку
        </Button>
      </div>
    </Panel>
  )
})

/** Что изменилось после последнего нажатия, одной фразой: для тех, кто графиков не видит. */
const News = memo(function News({ incident, shift }: ViewProps) {
  const { done, now, back } = shift
  const last = deedsOf(incident, done).at(-1)
  const beyond = incident.signals.map((signal) => ({ signal, value: read(incident, signal, done, now) })).filter(({ signal, value }) => isBad(signal, value))
  const deed = last?.t === now ? `${VERDICT[last.action.effect].text}. ${last.action.says}` : ''
  const state = back !== null ? wonText(incident, shift) : beyond.length ? `За границей: ${beyond.map(({ signal, value }) => `${SIGNALS[signal.id].full} ${signal.of} ${amount(signal.id, value)}`).join(', ')}` : 'За границей ничего нет'
  return (
    <p role="status" className="sr-only">
      {bare(`${clockAt(incident, now)}. ${deed} ${state}.`)}
    </p>
  )
})

/** Смена: оповещение, графики и действия на одном экране, журналы ниже. Потом вопросы и разбор на тех же местах. */
export function ShiftView({ incident, shift }: ViewProps) {
  /** Минута под указателем, общая для всех графиков; null - сейчас. */
  const [at, setAt] = useState<number | null>(null)
  const over = shift.back !== null

  const step = (next: Shift) => {
    setAt(null)
    setShift(next)
  }
  const reply = (question: 'cause' | 'prevent', option: number) => {
    const next = answer(shift, question, option)
    setShift(next)
    if (isSolved(incident, next)) useApp.getState().finishDevWork(incident.id)
  }

  const charts = <Charts incident={incident} shift={shift} at={at} onAt={setAt} />
  return (
    <div className={cx('mx-auto grid max-w-[1408px] items-start gap-3 p-3 min-[900px]:grid-cols-[minmax(0,1fr)_320px] min-[1340px]:grid-cols-[minmax(0,1fr)_390px] min-[1340px]:px-6', shift.read ? 'min-[900px]:grid-rows-[auto_auto_auto_1fr]' : 'min-[900px]:grid-rows-[auto_auto_1fr]')}>
      <div className="min-w-0 min-[900px]:col-span-2">{over ? <Over incident={incident} shift={shift} /> : <Alarm incident={incident} shift={shift} />}</div>
      <News incident={incident} shift={shift} />
      {shift.read ? <Story incident={incident} /> : charts}
      <aside aria-label={over ? 'Вопросы и хронология' : 'Действия'} className={cx('min-w-0 min-[900px]:h-full', shift.read ? 'min-[900px]:row-span-3' : 'min-[900px]:row-span-2')}>
        {/* Колонка едет вместе со страницей: пока читаешь журналы внизу, действия под рукой. */}
        <div className="space-y-3 min-[900px]:sticky min-[900px]:top-3 min-[900px]:max-h-[calc(100dvh-1.5rem)] min-[900px]:overflow-y-auto min-[900px]:rounded-xl min-[900px]:[scrollbar-width:thin]">
          {shift.read ? (
            <Timeline incident={incident} shift={shift} />
          ) : over ? (
            <Questions incident={incident} shift={shift} onAnswer={reply} onRead={() => setShift({ ...shift, read: true })} />
          ) : (
            <Actions incident={incident} shift={shift} onAct={(id) => step(act(incident, shift, id))} onWait={(minutes) => step(wait(incident, shift, minutes))} />
          )}
          {!shift.read && <Changes incident={incident} now={shift.now} onShow={setAt} />}
        </div>
      </aside>
      {shift.read && charts}
      <Logs incident={incident} shift={shift} />
    </div>
  )
}
