import { cx } from '@/shared/cx'
import { maskText } from '@/shared/net/ip'
import { PREFIXES, roomCount } from '../logic/rooms'
import { headline, plural } from '../texts/rooms'

const THUMB = 32
const MIN = PREFIXES[0]!
const MAX = PREFIXES.at(-1)!
const place = (prefix: number) => `${((prefix - MIN) / (MAX - MIN)) * 100}%`

/** Ползунок маски. Настоящий range: работают стрелки, Home и End. */
export function MaskSlider({ prefix, onChange }: { prefix: number; onChange: (prefix: number) => void }) {
  return (
    <div className="md:px-5">
      <div className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-y-0" style={{ left: THUMB / 2, right: THUMB / 2 }}>
          <span className="absolute top-1/2 h-2 w-full -translate-y-1/2 rounded-full bg-ink/15" />
          <span className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-ink" style={{ width: place(prefix) }} />
          {PREFIXES.map((tick) => (
            <span key={tick} className={cx('absolute top-1/2 h-5 w-1 -translate-1/2 rounded-full', tick <= prefix ? 'bg-ink' : 'bg-steel')} style={{ left: place(tick) }} />
          ))}
        </div>
        <input
          type="range"
          min={MIN}
          max={MAX}
          step={1}
          value={prefix}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label="Маска подсети"
          aria-valuetext={`${headline(prefix)}, ${maskText(prefix)}`}
          className={cx(
            'relative block h-10 w-full cursor-grab appearance-none rounded-lg bg-transparent active:cursor-grabbing',
            '[&::-webkit-slider-runnable-track]:h-10 [&::-webkit-slider-runnable-track]:bg-transparent',
            '[&::-webkit-slider-thumb]:h-10 [&::-webkit-slider-thumb]:w-8 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-md [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-ink [&::-webkit-slider-thumb]:bg-tape',
            '[&::-moz-range-thumb]:h-9 [&::-moz-range-thumb]:w-7 [&::-moz-range-thumb]:rounded-md [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-ink [&::-moz-range-thumb]:bg-tape',
          )}
        />
      </div>
      <div className="relative h-12" style={{ marginInline: THUMB / 2 }}>
        {PREFIXES.map((tick) => (
          // Деления можно щёлкать мышкой; с клавиатуры хватает самого ползунка, поэтому из Tab они убраны.
          <button
            key={tick}
            type="button"
            tabIndex={-1}
            onClick={() => onChange(tick)}
            className={cx('absolute top-0 h-12 -translate-x-1/2 rounded-md px-1 text-center leading-tight whitespace-nowrap transition-colors duration-150', tick === prefix ? 'text-ink' : 'text-ink-2 hover:text-ink')}
            style={{ left: place(tick) }}
          >
            <span className={cx('block font-mono text-[15px]', tick === prefix && 'font-bold')}>/{tick}</span>
            <span className="block text-sm tabular-nums">
              {roomCount(tick)}
              <span className="max-md:hidden"> {plural(roomCount(tick), 'комната', 'комнаты', 'комнат')}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
