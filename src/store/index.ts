import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createInitialConfig } from '@/core/router/initial'
import { createPacketsSlice, type PacketsSlice } from '@/modules/packets/slice'
import { createPathSlice, type PathSlice } from '@/modules/path/slice'
import { createSubnetsSlice, type SubnetsSlice } from '@/modules/subnets/slice'
import { createQuestSlice, type QuestSlice } from './quests'
import { createRouterSlice, type RouterSlice } from './router'
import { createTicketSlice, type TicketSlice } from './tickets'
import { createWinboxSlice, type WinboxSlice } from './winbox'

/** Единое состояние приложения: роутер, окна WinBox, квесты, заявки, уроки, теория и стенд живут в одном хранилище. */
export type AppState = RouterSlice & QuestSlice & TicketSlice & WinboxSlice & PathSlice & PacketsSlice & SubnetsSlice

/** Что браузер помнит между запусками. */
const saved = ({ version, config, completed, activeQuest, activeTicket, solvedTickets, lessonsDone, lastLesson, examBest }: AppState) => ({
  version,
  config,
  completed,
  activeQuest,
  activeTicket,
  solvedTickets,
  lessonsDone,
  lastLesson,
  examBest,
})
type Saved = ReturnType<typeof saved>

export const useApp = create<AppState>()(
  persist(
    (...args) => ({
      ...createRouterSlice(...args),
      ...createQuestSlice(...args),
      ...createTicketSlice(...args),
      ...createWinboxSlice(...args),
      ...createPathSlice(...args),
      ...createPacketsSlice(...args),
      ...createSubnetsSlice(...args),
    }),
    {
      // Поменялась форма данных - подними version и научи migrate дополнять старое сохранение.
      name: 'mikrotik-trainer',
      version: 2,
      // В первой версии роутер не знал пользователей, служб, очередей и VPN: недостающее берём с пустого роутера, пройденное не теряем.
      migrate: (old) => {
        const before = old as Saved
        return { ...before, config: { ...createInitialConfig(), ...before.config } }
      },
      partialize: saved,
    },
  ),
)
