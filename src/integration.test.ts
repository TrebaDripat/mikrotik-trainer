import { beforeEach, describe, expect, it } from 'vitest'
import { runProbe } from '@/core/sim/evaluate'
import { stateBefore } from '@/core/router/presets'
import { playQuest } from '@/modules/winbox/engine/driver'
import { QUESTS } from '@/shared/quests'
import { useApp } from '@/store'

/**
 * Стык двух половин приложения: квест, пройденный мышкой в окнах WinBox,
 * должен оживить именно те узлы схемы, которые обещает его описание.
 */
beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe.each(['v6', 'v7'] as const)('RouterOS %s', (version) => {
  it.each(QUESTS.map((quest) => [quest.title, quest] as const))('%s: пакеты проходят после квеста и не проходят до него', (_title, quest) => {
    const before = quest.probes.map((probe) => runProbe(probe, stateBefore(quest.id, version), version).ok)
    expect(before).toContain(false)
    playQuest(quest.id, version)
    const { config } = useApp.getState()
    for (const probe of quest.probes) expect(runProbe(probe, config, version)).toMatchObject({ ok: true })
  })

  it('каждый следующий квест не ломает предыдущие', () => {
    for (const [index, quest] of QUESTS.entries()) {
      playQuest(quest.id, version)
      const { config } = useApp.getState()
      for (const earlier of QUESTS.slice(0, index + 1)) {
        for (const probe of earlier.probes) expect(runProbe(probe, config, version), `${probe} после квеста ${quest.id}`).toMatchObject({ ok: true })
      }
    }
  })
})
