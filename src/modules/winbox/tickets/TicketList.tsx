import { Check } from 'lucide-react'
import { cx } from '@/shared/cx'
import { LEVELS } from '@/shared/lessons'
import { TICKETS } from '@/shared/tickets'
import { Button, Panel } from '@/shared/ui'
import { useApp } from '@/store'
import { startTicket, ticketDef } from './engine'

/** Стопка заявок. Лентой отмечена та, за которую стоит взяться следующей. */
export function TicketList({ className }: { className?: string }) {
  const solved = useApp((s) => s.solvedTickets)
  const open = TICKETS.filter((ticket) => ticketDef(ticket.id))
  const next = open.find((ticket) => !solved[ticket.id])
  return (
    <Panel aria-label="Заявки" className={cx('space-y-2 p-4 pb-1', className)}>
      <h2 className="text-[17px] font-semibold">Заявки</h2>
      <p className="text-sm text-ink-2">Сеть уже сломана, и подсветки здесь нет. Ищи причину сам, как на работе. Твои настройки роутера сменятся.</p>
      <ol className="divide-y divide-line border-t border-line">
        {open.map((ticket) => {
          const done = solved[ticket.id] ?? false
          const level = LEVELS.find((item) => item.id === ticket.level)!
          return (
            <li key={ticket.id} aria-current={ticket === next ? 'step' : undefined} className="grid grid-cols-[1.75rem_1fr_auto] items-center gap-x-3 py-2">
              <span aria-hidden className={cx('grid size-7 place-items-center rounded-md text-[15px] font-semibold tabular-nums', ticket === next ? 'bg-tape' : done ? 'bg-ok-soft text-ok' : 'bg-ink/8 text-ink-2')}>
                {done ? <Check className="size-4.5" /> : TICKETS.indexOf(ticket) + 1}
              </span>
              <div className="min-w-0">
                <h3 className="text-[15px] leading-snug font-semibold">
                  {ticket.title}
                  {done && <span className="sr-only">, решена</span>}
                </h3>
                <p className="text-sm text-ink-2">Ступень {level.number}. {level.title}</p>
              </div>
              <Button look={ticket === next ? 'primary' : 'secondary'} size="sm" className="min-h-9" aria-label={`${done ? 'Ещё раз' : 'Взять'}: ${ticket.title}`} title={ticket.text} onClick={() => startTicket(ticket.id)}>
                {done ? 'Ещё раз' : 'Взять'}
              </Button>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}
