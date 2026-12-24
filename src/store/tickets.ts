import type { StateCreator } from 'zustand'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import type { TicketId } from '@/shared/tickets'
import type { AppState } from './index'

export interface ActiveTicket {
  id: TicketId
  version: RosVersion
  /** Роутер до поломки: по нему схема знает, что вчера работало, и красит красным то, что сломалось. */
  before: RouterConfig
  /** Сколько подсказок открыто. */
  hints: number
}

export interface TicketSlice {
  activeTicket: ActiveTicket | null
  solvedTickets: Partial<Record<TicketId, true>>
  /** Последняя закрытая заявка: пока её не убрали, в колонке стоит разбор. gaveUp - ученик попросил показать причину. */
  closedTicket: { id: TicketId; version: RosVersion; gaveUp: boolean } | null
  beginTicket: (ticket: ActiveTicket) => void
  openHint: () => void
  closeTicket: (gaveUp: boolean) => void
  leaveTicket: () => void
}

export const createTicketSlice: StateCreator<AppState, [], [], TicketSlice> = (set) => ({
  activeTicket: null,
  solvedTickets: {},
  closedTicket: null,
  beginTicket: (activeTicket) => set({ activeTicket, closedTicket: null, activeQuest: null, nudge: null }),
  openHint: () => set((state) => (state.activeTicket ? { activeTicket: { ...state.activeTicket, hints: state.activeTicket.hints + 1 } } : state)),
  closeTicket: (gaveUp) =>
    set((state) => {
      if (!state.activeTicket) return state
      const { id, version } = state.activeTicket
      return { activeTicket: null, closedTicket: { id, version, gaveUp }, solvedTickets: gaveUp ? state.solvedTickets : { ...state.solvedTickets, [id]: true } }
    }),
  leaveTicket: () => set({ activeTicket: null, closedTicket: null }),
})
