import type { StateCreator } from 'zustand'
import type { AppState } from '@/store'
import type { DhcpReply, ScenarioId } from './scenarios/types'

/** Состояние модуля «Визуальная теория пакетов», которое должно пережить смену вкладки. */
export interface PacketsSlice {
  /** intro - развёрнуто ли «Что это и зачем» над сценой. */
  packets: { scenarioId: ScenarioId; step: number; dhcpReply: DhcpReply; intro: boolean }
  setPackets: (patch: Partial<PacketsSlice['packets']>) => void
}

export const createPacketsSlice: StateCreator<AppState, [], [], PacketsSlice> = (set) => ({
  packets: { scenarioId: 'dhcp', step: 0, dhcpReply: 'all', intro: true },
  setPackets: (patch) => set((state) => ({ packets: { ...state.packets, ...patch } })),
})
