import { memo, useEffect, useRef } from 'react'
import { ArrowRight, Check, CircleAlert, CircleCheck, PhoneCall, Wrench } from 'lucide-react'
import { cx } from '@/shared/cx'
import { lessonHref, lessonInfo } from '@/shared/lessons'
import { QuestionView } from '@/modules/path/ui/Quiz'
import { Button, Panel } from '@/shared/ui'
import { clockAt, isSolved, timelineOf, type Moment, type Shift } from '../engine'
import { dayWord } from '../scale'
import { call, setShift, useNextShift } from '../shift'
import type { Incident } from '../types'
import { DeedNumber, Verdict } from './Actions'
import { QUIET, useArrival, Words } from './Words'

/** Магазин работает: два вопроса по очереди. Графики и журналы рядом, ответ ищут в них. */
export function Questions({ incident, shift, onAnswer, onRead }: { incident: Incident; shift: Shift; onAnswer: (question: 'cause' | 'prevent', option: number) => void; onRead: () => void }) {
  const found = shift.cause.includes(incident.cause.right)
  const solved = isSolved(incident, shift)
  const end = useRef<HTMLDivElement>(null)
  // Колонка прокручивается сама: новый вопрос и кнопка не должны прятаться за её краем.
  useEffect(() => {
    if (found) end.current?.scrollIntoView({ block: 'nearest' })
  }, [found, solved])
  return (
    <Panel aria-label="Вопросы о смене" className="space-y-5 p-4">
      <p className="text-[15px] text-ink-2">Теперь можно разобраться. Графики и журналы на месте, ответ в них.</p>
      <QuestionView question={incident.cause} number={1} chosen={shift.cause} onChoose={(option) => onAnswer('cause', option)} />
      {found && (
        <div ref={end} className="space-y-4">
          <QuestionView question={incident.prevent} number={2} chosen={shift.prevent} onChoose={(option) => onAnswer('prevent', option)} />
          {solved && (
            <div className="space-y-2">
              <p className="flex items-center gap-2 font-semibold text-ok">
                <CircleCheck aria-hidden className="size-5" />
                Смена засчитана
              </p>
              <Button look="primary" className="w-full" onClick={onRead}>
                Открыть разбор
                <ArrowRight aria-hidden className="size-4" />
              </Button>
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}

/** Что случилось на самом деле и как увидеть это за минуту. */
export function Story({ incident }: { incident: Incident }) {
  const { story, path, lesson } = incident.debrief
  const next = useNextShift(incident.id)
  const title = useArrival()
  return (
    <Panel aria-label="Разбор смены" className="space-y-4 p-4 sm:p-5">
      <div className="space-y-1">
        <h2 ref={title} tabIndex={-1} className={cx('text-xl leading-tight font-semibold', QUIET)}>
          Что случилось на самом деле
        </h2>
        <p className="max-w-[72ch] text-[16px] leading-relaxed">
          <Words text={story} />
        </p>
      </div>
      <div className="space-y-1">
        <h3 className="text-[17px] font-semibold">Как увидеть это за минуту</h3>
        <ol className="max-w-[72ch] list-decimal space-y-1 pl-5 text-[16px] marker:text-ink-3">
          {path.map((line) => (
            <li key={line}>
              <Words text={line} />
            </li>
          ))}
        </ol>
      </div>
      <p className="text-[15px]">
        Подробно об этом урок{' '}
        <a href={lessonHref(lesson)} className="font-medium underline underline-offset-4 hover:bg-tape-soft">
          «{lessonInfo(lesson).title}»
        </a>
        .
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {next && (
          // Название бывает длиннее телефона: тогда кнопка растёт вниз, а не вбок.
          <Button look="primary" className="h-auto! min-h-10 shrink! py-2 text-left" onClick={() => call(next.id)}>
            Следующая смена: {next.title}
          </Button>
        )}
        <Button onClick={() => call(incident.id)}>Ещё раз</Button>
        <Button look="ghost" className="px-3!" onClick={() => setShift(null)}>
          К списку
        </Button>
      </div>
    </Panel>
  )
}

const ICON = { change: Wrench, start: CircleAlert, alert: PhoneCall, back: Check }

function Row({ incident, moment }: { incident: Incident; moment: Moment }) {
  const { kind, t, text, deed } = moment
  const Icon = kind === 'deed' ? null : ICON[kind]
  return (
    <li className="grid grid-cols-[3.2rem_1.5rem_minmax(0,1fr)] gap-x-2.5 text-[15px] leading-snug">
      <time className="pt-0.5 text-right text-ink-2 tabular-nums">{clockAt(incident, t)}</time>
      {/* Тонкая черта связывает события; у последнего её нет. */}
      <span className="flex flex-col items-center gap-1 [li:last-child_&]:after:hidden after:w-px after:flex-1 after:bg-line">
        {deed ? <DeedNumber>{deed.number}</DeedNumber> : Icon && <Icon aria-hidden className={cx('my-0.5 size-5 shrink-0', kind === 'start' ? 'text-bad' : kind === 'back' ? 'text-ok' : 'text-ink-2')} strokeWidth={kind === 'back' ? 2.75 : 2} />}
      </span>
      <div className="pt-0.5 pb-4">
        <p className={cx((kind === 'start' || kind === 'back') && 'font-semibold')}>
          {kind === 'start' && 'Началось. '}
          <span className={cx(kind === 'start' && 'font-normal')}>
            <Words text={text} />
          </span>
        </p>
        {deed && (
          <p className="text-[14px]">
            <Verdict effect={deed.action.effect} />
          </p>
        )}
      </div>
    </li>
  )
}

/** Хронология по минутам: так её пишут и в настоящем разборе. */
export const Timeline = memo(function Timeline({ incident, shift }: { incident: Incident; shift: Shift }) {
  const moments = timelineOf(incident, shift)
  return (
    <Panel aria-label="Хронология" className="p-4 pb-0">
      <h2 className="text-[17px] font-semibold">Хронология</h2>
      <p className="mb-3 text-[14px] text-ink-2">Числа в кружках — то, что сделано в эту смену. Время сервера{dayWord(incident, moments[0]!.t) && ', начиная со вчерашнего дня'}.</p>
      <ol>
        {moments.map((moment) => (
          <Row key={`${moment.kind} ${moment.t} ${moment.text}`} incident={incident} moment={moment} />
        ))}
      </ol>
    </Panel>
  )
})
