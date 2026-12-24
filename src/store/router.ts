import type { StateCreator } from 'zustand'
import { createInitialConfig } from '@/core/router/initial'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import type { AppState } from './index'

const HISTORY = 100

export interface RouterSlice {
  /** Переключатель в верхней панели WinBox. */
  version: RosVersion
  config: RouterConfig
  /** Кнопки Undo и Redo в панели WinBox. */
  past: RouterConfig[]
  future: RouterConfig[]
  setVersion: (version: RosVersion) => void
  /** Единственный способ поменять настройки роутера из окна. */
  changeConfig: (change: (config: RouterConfig) => RouterConfig) => void
  /** Поставить роутер в готовое состояние (старт квеста, сброс). История при этом очищается. */
  loadConfig: (config: RouterConfig) => void
  undo: () => void
  redo: () => void
}

export const createRouterSlice: StateCreator<AppState, [], [], RouterSlice> = (set) => ({
  version: 'v6',
  config: createInitialConfig(),
  past: [],
  future: [],
  setVersion: (version) => set({ version }),
  changeConfig: (change) =>
    set((state) => {
      const config = change(state.config)
      return config === state.config ? state : { config, past: [...state.past, state.config].slice(-HISTORY), future: [] }
    }),
  loadConfig: (config) => set({ config, past: [], future: [] }),
  undo: () =>
    set((state) => {
      const config = state.past.at(-1)
      return config ? { config, past: state.past.slice(0, -1), future: [state.config, ...state.future] } : state
    }),
  redo: () =>
    set((state) => {
      const [config, ...future] = state.future
      return config ? { config, future, past: [...state.past, state.config] } : state
    }),
})
