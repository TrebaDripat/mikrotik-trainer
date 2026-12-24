import { useEffect, useRef } from 'react'
import { CircleCheck, Lightbulb, MessageSquareQuote, Search, TriangleAlert } from 'lucide-react'
import { lessonHref, lessonInfo } from '@/shared/lessons'
import { TICKETS, ticketInfo, type TicketId } from '@/shared/tickets'
import { Button, Panel, Rich } from '@/shared/ui'
import { useApp } from '@/store'
import type { ActiveTicket } from '@/store/tickets'
import { QuietButton } from '../coach/QuietButton'
import { linesFor, startTicket, ticketDef, ticketState } from './engine'

/** Открытая заявка: кто жалуется, что известно, подсказки по одной. */
export function TicketView({ active }: { active: ActiveTicket }) {
  const config = useApp((s) => s.config)
  const version = useApp((s) => s.version)
  const touched = useApp((s) => s.past.length > 0)
  const { openHint, closeTicket, leaveTicket } = useApp.getState()
  const lastHint = useRef<HTMLLIElement>(null)
  // Новая подсказка встаёт под остальными: в невысокой колонке её иначе не заметить.
  useEffect(() => {
    lastHint.current?.scrollIntoView({ block: 'nearest' })
  }, [active.hints])
  const ticket = ticketDef(active.id)
  const info = ticketInfo(active.id)
  if (!ticket) return null
  const { ready, careless, failed } = ticketState(ticket, config, version)
  const hints = ticket.hints(active.version)
  return (
    <Panel aria-label="Заявка" className="space-y-4 p-4">
      <header>
        <p className="text-sm text-ink-2">Заявка, RouterOS {active.version}</p>
        <h2 className="text-xl leading-tight font-semibold">{info.title}</h2>
      </header>
      <blockquote className="flex gap-2.5 rounded-lg bg-sunken px-3 py-2.5 text-[15px]">
        <MessageSquareQuote aria-hidden className="mt-0.5 size-4.5 shrink-0 text-ink-2" />
        <span>
          <span className="block text-sm text-ink-2">{info.from}</span>
          {info.text}
        </span>
      </blockquote>
      <div>
        <h3 className="text-[15px] font-semibold">Что уже известно</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-[15px] marker:text-ink-3">
          {linesFor(ticket.known, active.version).map((line) => (
            <li key={line}>
              <Rich text={line} />
            </li>
          ))}
        </ul>
      </div>
      {active.hints > 0 && (
        <ol aria-label="Подсказки" className="space-y-2">
          {hints.slice(0, active.hints).map((hint, index) => (
            <li key={hint} ref={index === active.hints - 1 ? lastHint : undefined} className="flex scroll-mb-24 gap-2 rounded-lg bg-tape-soft px-3 py-2 text-[15px]">
              <Lightbulb aria-hidden className="mt-0.5 size-4.5 shrink-0" />
              <span>
                <Rich text={hint} />
              </span>
            </li>
          ))}
        </ol>
      )}
      {/* Кнопки нужны всегда: в невысокой колонке они прилипают к низу. */}
      <div className="sticky bottom-0 -mx-4 -mb-4 space-y-2 rounded-b-xl bg-paper px-4 pt-1 pb-4">
        <div aria-live="polite" className="empty:hidden">
          {ready && (
            <p className="flex gap-2 rounded-lg bg-ok-soft px-3 py-2 text-[15px] font-medium">
              <CircleCheck aria-hidden className="mt-0.5 size-4.5 shrink-0 text-ok" />
              Всё снова работает. Можно звонить человеку и закрывать заявку.
            </p>
          )}
          {careless && (
            <p className="flex gap-2 rounded-lg bg-bad-soft px-3 py-2 text-[15px]">
              <TriangleAlert aria-hidden className="mt-0.5 size-4.5 shrink-0 text-bad" />
              <span>
                Работает, но закрывать рано. <Rich text={careless} />
              </span>
            </p>
          )}
          {!ready && !careless && touched && failed.length > 0 && (
            <p className="flex gap-2 text-[15px] text-ink-2">
              <Search aria-hidden className="mt-0.5 size-4.5 shrink-0" />
              Ещё не работает. Красный узел на схеме подскажет, на ком проверять.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {ready ? (
          <Button look="primary" onClick={() => closeTicket(false)}>
            Закрыть заявку
          </Button>
        ) : (
          active.hints < hints.length && (
            <Button onClick={openHint}>
              <Lightbulb aria-hidden className="size-4.5" />
              {active.hints === 0 ? 'Подсказка' : 'Ещё подсказка'}
            </Button>
          )
        )}
        {!ready && active.hints === hints.length && <Button onClick={() => closeTicket(true)}>Показать разбор</Button>}
        <QuietButton onClick={leaveTicket}>Отложить</QuietButton>
        </div>
      </div>
    </Panel>
  )
}

/** Разбор закрытой заявки: что было, как найти за минуту, как не допустить снова. */
export function TicketDebrief({ id, gaveUp }: { id: TicketId; gaveUp: boolean }) {
  const solved = useApp((s) => s.solvedTickets)
  const version = useApp((s) => s.closedTicket?.version ?? s.version)
  const { leaveTicket } = useApp.getState()
  const ticket = ticketDef(id)
  if (!ticket) return null
  const { cause, path, prevent, lesson } = ticket.debrief
  const next = TICKETS.find((item) => item.id !== id && !solved[item.id] && ticketDef(item.id))
  return (
    <Panel aria-label="Разбор заявки" className="order-1 space-y-4 p-4">
      <h2 className="text-xl leading-tight font-semibold">
        {!gaveUp && (
          <span className="flex items-center gap-2 text-[15px] text-ok">
            <CircleCheck aria-hidden className="size-5" />
            Заявка закрыта
          </span>
        )}
        {ticketInfo(id).title}
      </h2>
      <div className="space-y-1 text-[15px]">
        <h3 className="font-semibold">Что было</h3>
        <p>
          <Rich text={cause} />
        </p>
      </div>
      <div className="space-y-1 text-[15px]">
        <h3 className="font-semibold">Как найти за минуту</h3>
        <ol className="list-decimal space-y-1 pl-5 marker:text-ink-3">
          {linesFor(path, version).map((line) => (
            <li key={line}>
              <Rich text={line} />
            </li>
          ))}
        </ol>
      </div>
      <div className="space-y-1 text-[15px]">
        <h3 className="font-semibold">Чтобы не повторилось</h3>
        <p>
          <Rich text={prevent} />
        </p>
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
          <Button look="primary" onClick={() => startTicket(next.id)}>
            Следующая заявка
          </Button>
        )}
        {gaveUp && <Button onClick={() => startTicket(id)}>Починить самому</Button>}
        <QuietButton onClick={leaveTicket}>К списку</QuietButton>
      </div>
    </Panel>
  )
}
