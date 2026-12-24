import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { runtimeOf } from '@/core/router/runtime'
import { useApp, type AppState } from '@/store'
import { nextMove, type Move } from '../engine/driver'
import { questDef } from '../engine/lookup'
import { questProgress, type QuestProgress } from '../engine/progress'
import type { QuestDef, Snapshot } from '../engine/types'

/** Где ученик в квесте и какое одно движение мышкой ему сейчас нужно. */
export interface QuestNow {
  quest: QuestDef
  progress: QuestProgress
  move: Move
  snapshot: Snapshot
}

type Source = Pick<AppState, 'config' | 'version' | 'windows' | 'openMenu' | 'openAddMenu' | 'safeModeBackup' | 'message' | 'activeQuest'>

/** Окошко WinBox с сообщением закрывают раньше всего остального. */
const CLOSE_MESSAGE: Move = { target: 'msg/ok', action: { do: 'click' } }

/** null - квеста нет или переключатель стоит на другой версии RouterOS. */
export function questNow({ config, version, windows, openMenu, openAddMenu, safeModeBackup, message, activeQuest }: Source): QuestNow | null {
  if (!activeQuest || activeQuest.version !== version) return null
  const snapshot: Snapshot = { config, version, runtime: runtimeOf(config, version), windows, openMenu, openAddMenu, safeMode: safeModeBackup !== null, confirmed: new Set(activeQuest.confirmed) }
  const quest = questDef(activeQuest.id, version)
  const progress = questProgress(quest, snapshot)
  return { quest, progress, snapshot, move: message ? CLOSE_MESSAGE : nextMove(progress.step, snapshot) }
}

export function useQuestNow(): QuestNow | null {
  const { config, version, windows, openMenu, openAddMenu, safeModeBackup, message, activeQuest } = useApp(
    useShallow((s) => ({ config: s.config, version: s.version, windows: s.windows, openMenu: s.openMenu, openAddMenu: s.openAddMenu, safeModeBackup: s.safeModeBackup, message: s.message, activeQuest: s.activeQuest })),
  )
  return useMemo(
    () => questNow({ config, version, windows, openMenu, openAddMenu, safeModeBackup, message, activeQuest }),
    [config, version, windows, openMenu, openAddMenu, safeModeBackup, message, activeQuest],
  )
}
