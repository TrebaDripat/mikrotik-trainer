import { useId } from 'react'
import { cx } from '@/shared/cx'
import { CHANGES, type ChangeId } from './changes'
import { duration, harmful, travel, type Line, type Spot } from './logic'
import { Token } from './Token'

/** Что стало с правкой, одной строкой. */
function outcome(line: Line, id: ChangeId, spot: Spot): { text: string; tone: string } {
  if (spot.at === 'stack') return { text: 'в стопке', tone: 'text-ink-3' }
  if (spot.at === 'belt') return { text: 'едет', tone: 'text-ink-2' }
  const trip = travel(line, id)
  if (trip.end === 'no-image') return { text: 'встала', tone: 'text-bad' }
  if (trip.end === 'caught') return { text: `снята, ${duration(trip.seconds)}`, tone: 'text-ink-2' }
  return harmful(trip) ? { text: 'дошла', tone: 'font-medium text-bad' } : { text: 'доехала', tone: 'font-medium text-ok' }
}

/** Стопка правок Ильи: выбрать одну. Жетон лежит на карточке, пока правка не уехала. */
export function Stack({ line, spots, chosen, onChoose }: { line: Line; spots: { id: ChangeId; spot: Spot }[]; chosen: ChangeId; onChoose: (id: ChangeId) => void }) {
  const group = useId()
  return (
    <fieldset className="grid grid-cols-2 gap-1.5 min-[620px]:grid-cols-4 min-[900px]:grid-cols-7">
      <legend className="sr-only">Какую правку отправить</legend>
      {CHANGES.map(({ id, name }) => {
        const { spot } = spots.find((item) => item.id === id)!
        const { text, tone } = outcome(line, id, spot)
        return (
          <label
            key={id}
            className={cx(
              'flex cursor-pointer flex-col gap-1.5 rounded-lg border p-2 transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink',
              id === chosen ? 'border-ink bg-tape-soft' : 'border-line bg-paper hover:border-ink-3',
            )}
          >
            <input type="radio" className="sr-only" name={group} value={id} checked={id === chosen} onChange={() => onChoose(id)} />
            <span className="flex h-8 items-center gap-2">
              <span className={cx('size-8 shrink-0 rounded-md', spot.at !== 'stack' && 'border-2 border-dashed border-steel')}>{spot.at === 'stack' && <Token id={id} chosen={false} />}</span>
              <span className={cx('text-[13px] leading-tight', tone)}>{text}</span>
            </span>
            <span className="text-[14px] leading-tight font-medium">{name}</span>
          </label>
        )
      })}
    </fieldset>
  )
}
