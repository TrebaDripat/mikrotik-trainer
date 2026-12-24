import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createPacketsSlice, type PacketsSlice } from '@/modules/packets/slice'
import { createSubnetsSlice, type SubnetsSlice } from '@/modules/subnets/slice'
import { createQuestSlice, type QuestSlice } from './quests'
import { createRouterSlice, type RouterSlice } from './router'
import { createWinboxSlice, type WinboxSlice } from './winbox'

/** Единое состояние приложения: роутер, окна WinBox, квесты, теория и стенд живут в одном хранилище. */
export type AppState = RouterSlice & QuestSlice & WinboxSlice & PacketsSlice & SubnetsSlice

export const useApp = create<AppState>()(
  persist(
    (...args) => ({
      ...createRouterSlice(...args),
      ...createQuestSlice(...args),
      ...createWinboxSlice(...args),
      ...createPacketsSlice(...args),
      ...createSubnetsSlice(...args),
    }),
    {
      // Поменялась форма данных - подними version: старое сохранение будет отброшено, а не сломает приложение.
      name: 'mikrotik-trainer',
      version: 1,
      partialize: ({ version, config, completed, activeQuest }) => ({ version, config, completed, activeQuest }),
    },
  ),
)
