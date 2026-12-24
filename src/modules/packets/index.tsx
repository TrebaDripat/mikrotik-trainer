import { Segmented } from '@/shared/ui'
import { useApp } from '@/store'
import { Player } from './Player'
import { SCENARIOS, scenarioById } from './scenarios'
import type { ScenarioId } from './scenarios/types'

const OPTIONS = SCENARIOS.map(({ id, label, term }) => ({ value: id, label: term ? `${label} (${term})` : label }))

/** «Визуальная теория пакетов»: пять сценариев, каждый по шагам. */
export default function PacketsModule() {
  const scenario = scenarioById(useApp((state) => state.packets.scenarioId))
  const setPackets = useApp((state) => state.setPackets)

  const choose = (scenarioId: ScenarioId) => setPackets({ scenarioId, step: 0 })

  return (
    <div className="mx-auto max-w-[1760px] px-3 pt-3 pb-4 min-[700px]:px-5">
      <h1 className="sr-only">Визуальная теория пакетов</h1>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5">
        <Segmented label="Сценарий" options={OPTIONS} value={scenario.id} onChange={choose} />
        <h2 className="text-[17px] font-medium text-ink-2">{scenario.question}</h2>
      </div>
      <Player key={scenario.id} scenario={scenario} />
    </div>
  )
}
