import { goToModule } from '@/app/navigation'
import { patchCheatsheet } from '@/modules/cheatsheet/store'
import type { LessonId } from '@/shared/lessons'
import { questInfo, questKey } from '@/shared/quests'
import { ticketInfo } from '@/shared/tickets'
import { useApp, type AppState } from '@/store'
import type { Practice, WinboxPlace } from './types'

/** Перейти от урока к делу: открыть сценарий, стенд, квест, заявку или шпаргалку сразу на нужном месте. */
export function openPractice(item: Practice, from: LessonId | null = null) {
  const app = useApp.getState()
  useApp.setState({ returnTo: from })
  if (item.to === 'scenario') {
    app.setPackets({ scenarioId: item.id, step: 0 })
    goToModule('packets')
  } else if (item.to === 'stand') {
    app.setSubnets({ section: item.id })
    goToModule('subnets')
  } else if (item.to === 'cheatsheet') {
    patchCheatsheet({ section: item.id })
    goToModule('cheatsheet')
  } else {
    app.requestWork(item.to === 'quest' ? { quest: item.id } : { ticket: item.id })
    goToModule('winbox')
  }
}

export const PRACTICE_BUTTON: Record<Practice['to'], string> = {
  scenario: 'Посмотреть пакеты',
  stand: 'Открыть стенд',
  quest: 'Начать квест',
  ticket: 'Взять заявку',
  cheatsheet: 'Открыть шпаргалку',
}

/** Имя квеста или заявки рядом с кнопкой. У остального имени нет, говорит сам текст. */
export function practiceTitle(item: Practice): string | null {
  if (item.to === 'quest') return `Квест ${questInfo(item.id).number}. ${questInfo(item.id).title}`
  if (item.to === 'ticket') return `Заявка «${ticketInfo(item.id).title}»`
  return null
}

export function isPracticeDone(item: Practice, state: Pick<AppState, 'completed' | 'solvedTickets'>): boolean {
  if (item.to === 'quest') return Boolean(state.completed[questKey(item.id, 'v6')] ?? state.completed[questKey(item.id, 'v7')])
  return item.to === 'ticket' && Boolean(state.solvedTickets[item.id])
}

/** Открыть окно WinBox, о котором говорит урок. */
export function openPlace({ windowId, tabId, version }: NonNullable<WinboxPlace['open']>, from: LessonId) {
  useApp.setState({ returnTo: from })
  useApp.getState().requestWindow(windowId, tabId, version)
  goToModule('winbox')
}
