import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { natRule, stateBefore } from '@/core/router/presets'
import { addItem } from '@/core/router/edit'
import { QUESTS } from '@/shared/quests'
import { useApp } from '@/store'
import { clickTarget, openDialog, openWindow, startQuest, switchVersion } from '../engine/actions'
import { runMove } from '../engine/driver'
import { questDef } from '../engine/lookup'
import { CoachPanel } from './CoachPanel'
import { useWbFocus } from './focus'
import { questNow } from './quest-now'
import { useCoach } from './state'

const app = () => useApp.getState()
const step = () => screen.queryByRole('heading', { level: 4 })?.textContent ?? null

/** Делает за ученика одно движение, как в самом макете. */
function move() {
  const now = questNow(app())
  if (now) act(() => runMove(now.move, now.progress.step))
}
const moveWhile = (busy: () => boolean) => {
  for (let i = 0; i < 20 && busy(); i++) move()
}
const finishQuest = () => {
  for (let i = 0; i < 60 && app().activeQuest; i++) move()
}

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
  useCoach.setState(useCoach.getInitialState(), true)
  useWbFocus.setState({ info: null })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('квеста нет', () => {
  it('показывает все квесты, выделяет следующий и отмечает пройденные в каждой версии', () => {
    useApp.setState({ completed: { 'base:v6': true, 'nat:v7': true } })
    render(<CoachPanel />)
    const items = within(screen.getByRole('region', { name: 'Квесты' })).getAllByRole('listitem')
    expect(items).toHaveLength(QUESTS.length)
    expect(items[0]).toHaveTextContent('Ещё раз')
    expect(items[0]).toHaveTextContent('Пройден')
    expect(items[1]).toHaveAttribute('aria-current', 'step')
    expect(items[2]).toHaveTextContent('Пройден в v7')
    expect(items[2]).toHaveTextContent('Начать')
  })

  it('рассказывает про верхнее окно и про то, на чём мышь', () => {
    render(<CoachPanel />)
    act(() => openWindow('firewall'))
    expect(screen.getByRole('heading', { name: /Что это за окно/ })).toHaveTextContent('Firewall')
    act(() => openDialog('nat-rule'))
    expect(screen.getByRole('heading', { name: /Что это за окно/ })).toHaveTextContent('New NAT Rule')
    expect(screen.getByText('В WinBox 4.')).toBeInTheDocument()
    act(() => useWbFocus.getState().show({ kind: 'field', label: 'Chain', hint: 'Когда подменять.', diff: 'В другой версии иначе.' }))
    expect(screen.getByText('Когда подменять.')).toBeInTheDocument()
    expect(screen.getByText('В другой версии иначе.')).toBeInTheDocument()
  })
})

describe('квест идёт', () => {
  it('начинается с кнопки и идёт следом за каждым щелчком', async () => {
    render(<CoachPanel />)
    await userEvent.click(screen.getByRole('button', { name: /Начать: Выход в интернет/ }))
    expect(app().config).toEqual(stateBefore('nat', 'v6'))
    expect(step()).toBe('Создай правило NAT')
    expect(screen.getByText(questDef('nat', 'v6').intro)).toBeInTheDocument()
    expect(screen.getByText('Нажми IP в меню слева')).toBeInTheDocument()
    move()
    expect(screen.getByText('Выбери Firewall в подменю IP')).toBeInTheDocument()
    moveWhile(() => step() === 'Создай правило NAT')
    expect(step()).toBe('Chain: srcnat')
    expect(screen.getByText('Этап 1 из 2, шаг 2 из 5')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Уже сделано' })).getByText('Создай правило NAT')).toBeInTheDocument()
  })

  it('на шаге «посмотри» ждёт «Понятно», а не «Показать»', async () => {
    act(() => startQuest('nat', 'v6'))
    render(<CoachPanel />)
    expect(screen.getByRole('button', { name: 'Показать' })).toBeEnabled()
    moveWhile(() => questNow(app())?.move.action.do !== 'look')
    expect(screen.queryByRole('button', { name: 'Показать' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Понятно' }))
    expect(app().activeQuest).toBeNull()
  })

  it('объясняет ошибку в уже созданной записи', () => {
    act(() => startQuest('nat', 'v6'))
    render(<CoachPanel />)
    expect(screen.queryByRole('alert')).toBeNull()
    act(() => app().changeConfig((config) => addItem(config, 'nat', natRule(config, { chain: 'srcnat', action: 'accept', outIfaceId: 'ether1' }))))
    expect(screen.getByRole('alert')).toHaveTextContent('сверь Chain, Out. Interface и Action')
    // Слова про новую запись здесь только сбили бы с толку.
    expect(step()).toBe('Исправь эту запись')
    expect(screen.queryByText(/синий плюс/)).toBeNull()
  })

  it('останавливает поспешное OK короткой репликой, которая сама исчезает', () => {
    vi.useFakeTimers()
    act(() => startQuest('nat', 'v6'))
    render(<CoachPanel />)
    moveWhile(() => step() === 'Создай правило NAT')
    act(() => clickTarget('dlg:nat-rule/btn:ok'))
    expect(screen.getByText(/Рано: сначала/)).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(7000))
    expect(screen.queryByText(/Рано: сначала/)).toBeNull()
  })

  it('в другой версии ставит квест на паузу и предлагает вернуться', async () => {
    act(() => startQuest('nat', 'v6'))
    render(<CoachPanel />)
    act(() => switchVersion('v7'))
    expect(step()).toBeNull()
    expect(screen.getByRole('heading', { name: 'Квест ждёт в RouterOS v6' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Вернуть RouterOS v6' }))
    expect(app().version).toBe('v6')
    expect(step()).toBe('Создай правило NAT')
  })

  it('выйти можно в любой момент', async () => {
    act(() => startQuest('nat', 'v6'))
    render(<CoachPanel />)
    await userEvent.click(screen.getByRole('button', { name: 'Выйти из квеста' }))
    expect(app().activeQuest).toBeNull()
    expect(screen.getByRole('region', { name: 'Квесты' })).toBeInTheDocument()
  })
})

describe('квест пройден', () => {
  const quest = questDef('nat', 'v6')
  afterEach(() => {
    delete quest.compare
  })

  it('показывает итог один раз: закрытый не возвращается, новый появляется даже после сброса прогресса', async () => {
    act(() => startQuest('nat', 'v6'))
    render(<CoachPanel />)
    finishQuest()
    for (const line of quest.outro) expect(screen.getByText(line)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Следующий квест' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'К списку квестов' }))
    expect(screen.queryByText(quest.outro[0]!)).toBeNull()

    act(() => app().resetProgress())
    act(() => startQuest('nat', 'v6'))
    finishQuest()
    expect(screen.getByText(quest.outro[0]!)).toBeInTheDocument()
  })

  it('показывает таблицу «где в v6 и где в v7», если она есть в квесте', () => {
    act(() => startQuest('nat', 'v6'))
    render(<CoachPanel />)
    quest.compare = [{ task: 'Пароль Wi-Fi', v6: 'Security Profiles', v7: 'Security' }]
    finishQuest()
    const table = screen.getByRole('table')
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['RouterOS v6', 'RouterOS v7'])
    expect(within(table).getByRole('rowheader', { name: 'Пароль Wi-Fi' })).toBeInTheDocument()
    expect(within(table).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['Security Profiles', 'Security'])
  })
})

describe('смена версии', () => {
  it('рассказывает, что куда переехало, и убирается кнопкой', async () => {
    render(<CoachPanel />)
    expect(screen.queryByRole('heading', { name: 'Что изменилось' })).toBeNull()
    act(() => switchVersion('v7'))
    const summary = screen.getByRole('region', { name: 'Что изменилось' })
    expect(within(summary).getByRole('table')).toHaveTextContent('Wireless > Security Profiles')
    await userEvent.click(screen.getByRole('button', { name: 'Скрыть сводку' }))
    expect(screen.queryByRole('heading', { name: 'Что изменилось' })).toBeNull()
  })
})
