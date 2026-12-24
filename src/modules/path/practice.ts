import { goToModule } from '@/app/navigation'
import { patchCheatsheet } from '@/modules/cheatsheet/store'
import { workInfo, type WorkId } from '@/shared/devops/works'
import type { LessonId } from '@/shared/lessons'
import { questInfo, questKey } from '@/shared/quests'
import { ticketInfo } from '@/shared/tickets'
import { useApp, type AppState } from '@/store'
import type { Practice, WinboxPlace } from './types'

/** Перейти от урока к делу: открыть сценарий, стенд, квест, задание или шпаргалку сразу на нужном месте. */
export function openPractice(item: Practice, from: LessonId | null = null) {
  const app = useApp.getState()
  useApp.setState({ returnTo: from })
  switch (item.to) {
    case 'scenario':
      app.setPackets({ scenarioId: item.id, step: 0 })
      return goToModule('packets')
    case 'stand':
      app.setSubnets({ section: item.id })
      return goToModule('subnets')
    case 'cheatsheet':
      patchCheatsheet({ section: item.id })
      return goToModule('cheatsheet')
    case 'quest':
      app.requestWork({ quest: item.id })
      return goToModule('winbox')
    case 'ticket':
      app.requestWork({ ticket: item.id })
      return goToModule('winbox')
    case 'work':
      app.requestDevWork(item.id)
      return goToModule(workInfo(item.id).place)
    case 'line':
      app.setLine(item.id)
      return goToModule('delivery')
    case 'notes':
      app.setNotes(item.id)
      return goToModule('notes')
  }
}

const BUTTON: Record<Exclude<Practice['to'], 'work'>, string> = {
  scenario: 'Посмотреть пакеты',
  stand: 'Открыть стенд',
  quest: 'Начать квест',
  ticket: 'Взять заявку',
  cheatsheet: 'Открыть шпаргалку',
  line: 'Открыть стенд',
  notes: 'Открыть шпаргалку',
}

export function practiceButton(item: Practice, done: boolean): string {
  if (item.to === 'work') return done ? 'Ещё раз' : workInfo(item.id).kind === 'learn' ? 'Начать задание' : 'Взяться за поломку'
  return done && item.to === 'quest' ? 'Пройти ещё раз' : BUTTON[item.to]
}

const workTitle = (id: WorkId) => {
  const { kind, place, title } = workInfo(id)
  return `${kind === 'learn' ? 'Задание' : place === 'oncall' ? 'Дежурство' : 'Поломка'} «${title}»`
}

/** Имя квеста, заявки или задания рядом с кнопкой. У остального имени нет, говорит сам текст. */
export function practiceTitle(item: Practice): string | null {
  if (item.to === 'quest') return `Квест ${questInfo(item.id).number}. ${questInfo(item.id).title}`
  if (item.to === 'ticket') return `Заявка «${ticketInfo(item.id).title}»`
  return item.to === 'work' ? workTitle(item.id) : null
}

export function isPracticeDone(item: Practice, state: Pick<AppState, 'completed' | 'solvedTickets' | 'worksDone'>): boolean {
  if (item.to === 'quest') return Boolean(state.completed[questKey(item.id, 'v6')] ?? state.completed[questKey(item.id, 'v7')])
  if (item.to === 'work') return Boolean(state.worksDone[item.id])
  return item.to === 'ticket' && Boolean(state.solvedTickets[item.id])
}

/** Открыть окно WinBox, о котором говорит урок. */
export function openPlace({ windowId, tabId, version }: NonNullable<WinboxPlace['open']>, from: LessonId) {
  useApp.setState({ returnTo: from })
  useApp.getState().requestWindow(windowId, tabId, version)
  goToModule('winbox')
}

/** Вставить команду из урока в учебный терминал. Enter нажимает ученик: он должен видеть, что запускает. */
export function openCommand(command: string, from: LessonId) {
  useApp.setState({ returnTo: from })
  useApp.getState().requestCommand(command)
  goToModule('terminal')
}
