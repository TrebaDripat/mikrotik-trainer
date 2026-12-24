import { create } from 'zustand'
import { createInitialConfig } from '@/core/router/initial'
import { stateAfter } from '@/core/router/presets'
import type { RosVersion } from '@/core/router/types'
import type { QuestId } from '@/shared/quests'
import { useApp, type AppState } from '@/store'
import { startQuest } from '../engine/actions'
import { useWbFocus } from './focus'

/** Кнопка «Показать» в работе: курсор едет к цели, несёт строку (перетаскивание), щёлкает, уходит. */
export interface Demo {
  phase: 'travel' | 'carry' | 'press' | 'done'
  /** Откуда выезжает курсор, в координатах окна браузера; null - от правого края макета. */
  from: { x: number; y: number } | null
}

/** Память тренера, которая живёт до закрытия страницы: что ученик уже прочитал и убрал. */
interface CoachState {
  /** Итог этого квеста уже закрыли. Сравниваем сам объект: после сброса прогресса seq начинается заново. */
  seenFinish: AppState['lastCompleted']
  /** Версия, об отличиях которой уже рассказали; с неё же ученик начал. */
  seenVersion: RosVersion
  /** Чем заняться: учиться по квестам или чинить по заявкам. */
  tab: 'quests' | 'tickets'
  /** В роутере стоит готовый офис, а не то, что настроил ученик. */
  office: boolean
  demo: Demo | null
}

export const useCoach = create<CoachState>()(() => ({ seenFinish: null, seenVersion: useApp.getState().version, tab: 'quests', office: false, demo: null }))

export const dismissFinish = () => useCoach.setState({ seenFinish: useApp.getState().lastCompleted })
export const dismissVersionDiff = () => useCoach.setState({ seenVersion: useApp.getState().version })

/** Начать квест: прошлый итог и сводка о версиях больше не нужны, место в колонке занимает шаг. */
export function beginQuest(id: QuestId, version: RosVersion) {
  startQuest(id, version)
  useWbFocus.getState().show(null)
  useCoach.setState({ seenFinish: useApp.getState().lastCompleted, seenVersion: version, tab: 'quests', office: false })
}

const EMPTY = JSON.stringify(createInitialConfig())

/** Урок просит показать окно, а роутер из коробки и окно пустое. Ставим готовый офис, но свою работу ученика не трогаем никогда. */
export function showOffice() {
  const app = useApp.getState()
  if (app.activeQuest || app.activeTicket || JSON.stringify(app.config) !== EMPTY) return
  app.loadConfig(stateAfter('care', app.version))
  useCoach.setState({ office: true })
}

export function leaveOffice() {
  const app = useApp.getState()
  app.setWindows(() => [])
  app.loadConfig(createInitialConfig())
  useCoach.setState({ office: false })
}
