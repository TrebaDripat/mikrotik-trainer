import { useState } from 'react'
import { PlaybackControls, usePlayback } from '@/shared/ui'
import { holdDash } from './label'
import { scenarioById } from './scenarios'
import type { ScenarioId } from './scenarios/types'
import { Scene } from './scene/Scene'

/** Сценарий прямо в уроке: та же сцена и те же шаги, но своё место в них, без осмотра посылки и клавиш. */
export default function EmbeddedScenario({ id }: { id: ScenarioId }) {
  const scenario = scenarioById(id)
  const { steps } = scenario
  const [index, setIndex] = useState(0)
  const step = steps[index]!
  const playback = usePlayback({ length: steps.length, index, onChange: setIndex, stepMs: 3000 + step.plain.join('').length * 24 })
  return (
    <div className="-m-4 sm:-m-5">
      <div aria-live="polite" aria-atomic className="flex flex-wrap items-baseline gap-x-3 px-4 py-2.5 sm:px-5">
        <span className="text-[15px] text-ink-2 tabular-nums">
          Шаг {index + 1} из {steps.length}
        </span>
        <h4 className="text-lg leading-7 font-semibold">{step.title}</h4>
      </div>
      <Scene scenario={scenario} steps={steps} index={index} className="h-[548px] border-y border-line" />
      <div className="space-y-3 px-4 py-3 sm:px-5">
        <PlaybackControls playback={playback} labels={steps.map((item) => item.title)} />
        <div className="min-h-[6.5rem] max-w-[72ch] space-y-1.5 text-[16px] leading-relaxed">
          {step.plain.map((text) => (
            <p key={text}>{holdDash(text)}</p>
          ))}
        </div>
      </div>
    </div>
  )
}
