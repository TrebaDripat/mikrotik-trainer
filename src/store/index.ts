import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createInitialConfig } from '@/core/router/initial'
import { createPacketsSlice, type PacketsSlice } from '@/modules/packets/slice'
import { createPathSlice, type PathSlice } from '@/modules/path/slice'
import { createSubnetsSlice, type SubnetsSlice } from '@/modules/subnets/slice'
import { createDevopsSlice, type DevopsSlice } from './devops'
import { createQuestSlice, type QuestSlice } from './quests'
import { createRouterSlice, type RouterSlice } from './router'
import { createTicketSlice, type TicketSlice } from './tickets'
import { createWinboxSlice, type WinboxSlice } from './winbox'

/** Единое состояние приложения: роутер, окна WinBox, квесты, заявки, уроки, теория, стенд и направление DevOps живут в одном хранилище. */
export type AppState = RouterSlice & QuestSlice & TicketSlice & WinboxSlice & PathSlice & PacketsSlice & SubnetsSlice & DevopsSlice

/** Что браузер помнит между запусками. */
const saved = ({ version, config, completed, activeQuest, activeTicket, solvedTickets, lessonsDone, lastLesson, examBest, track, worksDone }: AppState) => ({
  version,
  config,
  completed,
  activeQuest,
  activeTicket,
  solvedTickets,
  lessonsDone,
  lastLesson,
  examBest,
  track,
  worksDone,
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
      ...createDevopsSlice(...args),
    }),
    {
      // Поменялась форма данных - подними version и научи migrate дополнять старое сохранение.
      name: 'mikrotik-trainer',
      version: 3,
      migrate: (old, version) => {
        const before = old as Omit<Saved, 'lastLesson' | 'examBest'> & { lastLesson?: unknown; examBest?: unknown }
        // В первой версии роутер не знал пользователей, служб, очередей и VPN: недостающее берём с пустого роутера, пройденное не теряем.
        const config = { ...createInitialConfig(), ...before.config }
        if (version >= 3) return { ...(old as Saved), config }
        // До третьей версии направление было одно: последний урок и лучший результат относятся к сетям.
        return {
          ...before,
          config,
          lastLesson: typeof before.lastLesson === 'string' ? { net: before.lastLesson } : {},
          examBest: typeof before.examBest === 'number' ? { net: before.examBest } : {},
          track: 'net',
          worksDone: {},
        } as Saved
      },
      partialize: saved,
    },
  ),
)
