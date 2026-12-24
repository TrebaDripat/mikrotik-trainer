import { create } from 'zustand'
import type { MoveGroupId, TroubleId } from './data/types'

export type Section = 'moves' | 'troubles' | 'flags' | 'glossary' | 'tables' | 'checklists'
export type Filter = 'all' | MoveGroupId | 'winbox'

/**
 * Что открыто и отмечено в шпаргалке. Ученик посреди списка уходит в тренажёр и возвращается,
 * поэтому это живёт вне компонента. В общее хранилище и в память браузера не попадает.
 */
interface CheatsheetState {
  section: Section
  query: string
  filter: Filter
  troubleId: TroubleId
  /** Отмеченные пункты: «no-internet/cable». */
  ticked: Record<string, boolean>
}

export const useCheatsheet = create<CheatsheetState>()(() => ({ section: 'troubles', query: '', filter: 'all', troubleId: 'no-internet', ticked: {} }))

export const patchCheatsheet = (patch: Partial<CheatsheetState>) => useCheatsheet.setState(patch)
