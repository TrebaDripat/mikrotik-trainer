import type { StateCreator } from 'zustand'
import type { AppState } from '@/store'

/** Состояние модуля «Визуальная теория пакетов», которое должно пережить смену вкладки. */
export interface PacketsSlice {
  packets: { scenarioId: string; step: number }
  setPackets: (patch: Partial<PacketsSlice['packets']>) => void
}

export const createPacketsSlice: StateCreator<AppState, [], [], PacketsSlice> = (set) => ({
  packets: { scenarioId: 'dhcp', step: 0 },
  setPackets: (patch) => set((state) => ({ packets: { ...state.packets, ...patch } })),
})
