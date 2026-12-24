import { Segmented, WhyPanel } from '@/shared/ui'
import { useApp } from '@/store'
import { Player } from './Player'
import { SCENARIOS, scenarioById } from './scenarios'
import type { ScenarioId } from './scenarios/types'

const OPTIONS = SCENARIOS.map(({ id, label, term }) => ({ value: id, label: term ? `${label} (${term})` : label }))

/** «Визуальная теория пакетов»: сценарии, каждый по шагам. */
export default function PacketsModule() {
  const { scenarioId, intro } = useApp((state) => state.packets)
  const scenario = scenarioById(scenarioId)
  const setPackets = useApp((state) => state.setPackets)

  const choose = (id: ScenarioId) => setPackets({ scenarioId: id, step: 0 })

  return (
    <div className="mx-auto max-w-[1760px] px-3 pt-3 pb-4 min-[700px]:px-5">
      <h1 className="sr-only">Визуальная теория пакетов</h1>
      <Segmented label="Сценарий" options={OPTIONS} value={scenario.id} onChange={choose} />
      <div className="mt-3">
        <WhyPanel heading={scenario.question} text={{ ...scenario.intro, lesson: scenario.lesson }} open={intro} onToggle={() => setPackets({ intro: !intro })} />
      </div>
      <Player key={scenario.id} scenario={scenario} />
    </div>
  )
}
