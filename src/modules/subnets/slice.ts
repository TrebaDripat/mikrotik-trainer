import type { StateCreator } from 'zustand'
import type { AppState } from '@/store'
import type { FaultId } from './logic/faults'
import { START_OCTETS, type DeviceId, type Octets } from './logic/rooms'
import { START_STAND, type HostKey, type Stand } from './logic/vlan'

/** Разделы стенда. drill - задачи на подсети. */
export type StandSection = 'subnets' | 'drill' | 'vlan' | 'errors'

/** Состояние модуля «Стенд подсетей и VLAN», которое должно пережить смену вкладки. */
export interface SubnetsSlice {
  subnets: {
    section: StandSection
    /** Развёрнуто ли «Что это и зачем» под переключателем разделов. */
    intro: boolean
    prefix: number
    /** Последнее число адреса каждого устройства. */
    octets: Octets
    /** Чьими глазами смотрим на план. */
    viewer: DeviceId
    /** Адрес внутри комнаты, на которую щёлкнули; null - комната того, кто смотрит. */
    room: number | null
    stand: Stand
    from: HostKey
    to: HostKey
    fault: FaultId
  }
  setSubnets: (patch: Partial<SubnetsSlice['subnets']>) => void
}

export const createSubnetsSlice: StateCreator<AppState, [], [], SubnetsSlice> = (set) => ({
  subnets: {
    section: 'subnets',
    intro: true,
    prefix: 24,
    octets: START_OCTETS,
    viewer: 'laptop',
    room: null,
    stand: START_STAND,
    from: 'accountant',
    to: 'server',
    fault: 'none',
  },
  setSubnets: (patch) => set((state) => ({ subnets: { ...state.subnets, ...patch } })),
})
