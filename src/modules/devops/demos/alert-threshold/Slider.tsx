import { useId } from 'react'

/** Ползунок по готовым значениям: на телефоне по ним легче попасть, чем по сплошной шкале. */
export function Slider({ label, steps, value, text, onChange }: { label: string; steps: readonly number[]; value: number; text: string; onChange: (value: number) => void }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="flex flex-wrap justify-between gap-x-3 text-[15px]">
        <span className="font-medium">{label}</span>
        <b className="font-semibold tabular-nums">{text}</b>
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={steps.length - 1}
        value={steps.indexOf(value)}
        aria-valuetext={text}
        onChange={(event) => onChange(steps[Number(event.target.value)]!)}
        className="block h-9 w-full cursor-pointer accent-ink"
      />
    </div>
  )
}
