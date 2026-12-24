import type { StateCreator } from 'zustand'
import type { CollectionKey, RosVersion, RouterConfig } from '@/core/router/types'
import type { QuestId } from '@/shared/quests'
import type { TicketId } from '@/shared/tickets'
import type { AppState } from './index'

/** Плавающее окно внутри рабочей области WinBox: список, диалог или мастер. */
export interface WbWindow {
  /** window:firewall, dialog:nat-rule, wizard:dhcp-setup. Одно окно каждого вида за раз. */
  key: string
  kind: 'window' | 'dialog' | 'wizard'
  defId: string
  x: number
  y: number
  z: number
  maximized: boolean
  /** Активная вкладка; у мастера - текущая страница, на последней 'done'. */
  tab: string
  /** Выделенная строка списка. */
  selected: string | null
  /** Какая запись открыта в диалоге; null - новая. */
  itemId: string | null
  /** Значения полей до нажатия OK или Apply. */
  draft: Record<string, unknown>
  /** Поля, которые ученик менял руками. */
  touched: string[]
}

/** Маленькое окно поверх остальных. error - ошибка, как её пишет WinBox; info - пояснение тренажёра. */
export interface WbMessage {
  kind: 'error' | 'info'
  text: string
}

/** Окошко Comment, открытое для записи. */
export interface WbComment {
  collection: CollectionKey
  itemId: string
  text: string
}

export interface WinboxSlice {
  windows: WbWindow[]
  /** Раскрытый пункт левого меню: ip, system ... */
  openMenu: string | null
  /** Раскрытый список у кнопки «+»: адрес цели вида win:interfaces/interface/btn:add. */
  openAddMenu: string | null
  message: WbMessage | null
  commentFor: WbComment | null
  /** Safe Mode: копия настроек, к которой роутер вернётся при обрыве связи. */
  safeModeBackup: RouterConfig | null
  /** Просьба другого модуля открыть окно, например ссылка из шпаргалки. version - версия, в которой оно есть. */
  pendingWindow: { windowId: string; tabId?: string; version?: RosVersion } | null
  /** Просьба урока начать квест или взять заявку: тренажёр выполнит её, когда откроется. */
  pendingWork: { quest: QuestId } | { ticket: TicketId } | null
  setWindows: (change: (windows: WbWindow[]) => WbWindow[]) => void
  setOpenMenu: (menu: string | null) => void
  setOpenAddMenu: (target: string | null) => void
  setMessage: (message: WbMessage | null) => void
  setCommentFor: (comment: WbComment | null) => void
  setSafeModeBackup: (config: RouterConfig | null) => void
  requestWindow: (windowId: string, tabId?: string, version?: RosVersion) => void
  clearPendingWindow: () => void
  requestWork: (work: { quest: QuestId } | { ticket: TicketId } | null) => void
}

export const createWinboxSlice: StateCreator<AppState, [], [], WinboxSlice> = (set) => ({
  windows: [],
  openMenu: null,
  openAddMenu: null,
  message: null,
  commentFor: null,
  safeModeBackup: null,
  pendingWindow: null,
  pendingWork: null,
  setWindows: (change) => set((state) => ({ windows: change(state.windows) })),
  setOpenMenu: (openMenu) => set({ openMenu }),
  setOpenAddMenu: (openAddMenu) => set({ openAddMenu }),
  setMessage: (message) => set({ message }),
  setCommentFor: (commentFor) => set({ commentFor }),
  setSafeModeBackup: (safeModeBackup) => set({ safeModeBackup }),
  requestWindow: (windowId, tabId, version) => set({ pendingWindow: { windowId, tabId, version } }),
  clearPendingWindow: () => set({ pendingWindow: null }),
  requestWork: (pendingWork) => set({ pendingWork }),
})
