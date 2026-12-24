import { Fragment } from 'react'
import { cx } from '@/shared/cx'
import { Rich } from '@/shared/ui'
import type { Card } from './details'

/** Карточка части сервера: где она живёт и какой командой на неё посмотреть. Щелчок по команде вставляет её в терминал. */
export function PartCard({ id, card, busy, onInsert, className }: { id: string; card: Card; busy: boolean; onInsert: (command: string) => void; className?: string }) {
  return (
    <div id={id} role="group" aria-label={card.title} className={cx('w-full rounded-xl border border-line bg-paper p-3.5 text-[15px] leading-snug shadow-panel', className)}>
      <p className="font-semibold">{card.title}</p>
      <p className="mt-1 text-ink-2">
        <Rich text={card.about} />
      </p>
      <dl className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        {card.rows.map(([name, value]) => (
          <Fragment key={name}>
            <dt className="text-ink-2">{name}</dt>
            <dd className="font-mono text-[14px] [overflow-wrap:anywhere]">{value}</dd>
          </Fragment>
        ))}
      </dl>
      <p className="mt-2.5 text-ink-2">Вставить в терминал:</p>
      <ul aria-label="Вставить в терминал" className="mt-1 space-y-1">
        {card.commands.map((command) => (
          <li key={command}>
            <button
              type="button"
              disabled={busy}
              onClick={() => onInsert(command)}
              className="block min-h-9 w-full rounded-lg bg-ink/8 px-3 py-1.5 text-left font-mono text-[14px] [overflow-wrap:anywhere] transition-colors duration-150 hover:bg-ink/14 disabled:opacity-60"
            >
              {command}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
