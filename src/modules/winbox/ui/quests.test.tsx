import { beforeEach, expect, it } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { QUESTS } from '@/shared/quests'
import { useApp } from '@/store'
import { questDef } from '../engine/lookup'
import { walkQuest } from './walk'

/** Все квесты в обеих версиях руками ученика: щелчки, клавиатура, раскрытые списки и перетаскивание в настоящем DOM. */
beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

it.each(QUESTS.flatMap(({ id }) => (['v6', 'v7'] as const).map((version) => [id, version] as const)))(
  'квест %s в %s проходится мышкой и клавиатурой',
  async (id, version) => {
    const log = await walkQuest(id, version)
    expect(useApp.getState().config).toEqual(stateAfter(id, version))
    expect(useApp.getState().completed).toEqual({ [`${id}:${version}`]: true })
    // Каждый этап был на экране: ни один не проскочил молча.
    for (const stage of questDef(id, version).stages) expect(stage.steps.some((step) => log.includes(step.title)), stage.title).toBe(true)
  },
  30_000,
)
