import type { StateCreator } from 'zustand'
import type { LineId, NotesSection, WorkId } from '@/shared/devops/works'
import type { TrackId } from '@/shared/tracks'
import type { AppState } from './index'

/** Направление и всё, что в DevOps делают руками. */
export interface DevopsSlice {
  /** Направление, в котором были в последний раз: с него приложение и откроется. */
  track: TrackId
  /** Где остановились в каждом направлении, адрес целиком. До закрытия страницы. */
  places: Partial<Record<TrackId, string>>
  worksDone: Partial<Record<WorkId, true>>
  /** Просьба урока начать задание: раздел выполнит её, когда откроется. */
  pendingDevWork: WorkId | null
  /** Команда из урока: терминал вставит её в строку ввода, но нажмёт Enter ученик. */
  pendingCommand: string | null
  /** Открытый стенд раздела «Конвейер». */
  line: LineId
  /** Открытый раздел шпаргалки DevOps. */
  notes: NotesSection
  visit: (track: TrackId, place: string) => void
  finishDevWork: (id: WorkId) => void
  requestDevWork: (id: WorkId | null) => void
  requestCommand: (command: string | null) => void
  setLine: (line: LineId) => void
  setNotes: (notes: NotesSection) => void
}

export const createDevopsSlice: StateCreator<AppState, [], [], DevopsSlice> = (set) => ({
  track: 'net',
  places: {},
  worksDone: {},
  pendingDevWork: null,
  pendingCommand: null,
  line: 'image',
  notes: 'commands',
  visit: (track, place) => set((state) => ({ track, places: { ...state.places, [track]: place } })),
  finishDevWork: (id) => set((state) => (state.worksDone[id] ? state : { worksDone: { ...state.worksDone, [id]: true } })),
  requestDevWork: (pendingDevWork) => set({ pendingDevWork }),
  requestCommand: (pendingCommand) => set({ pendingCommand }),
  setLine: (line) => set({ line }),
  setNotes: (notes) => set({ notes }),
})
