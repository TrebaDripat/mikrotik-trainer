import type { StateCreator } from 'zustand'
import type { AppState } from '@/store'

/** Состояние модуля «Стенд подсетей и VLAN», которое должно пережить смену вкладки. */
export interface SubnetsSlice {
  subnets: { section: 'subnets' | 'vlan' | 'errors'; prefix: number }
  setSubnets: (patch: Partial<SubnetsSlice['subnets']>) => void
}

export const createSubnetsSlice: StateCreator<AppState, [], [], SubnetsSlice> = (set) => ({
  subnets: { section: 'subnets', prefix: 24 },
  setSubnets: (patch) => set((state) => ({ subnets: { ...state.subnets, ...patch } })),
})
