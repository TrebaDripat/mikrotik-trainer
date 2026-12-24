import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { createInitialConfig } from '@/core/router/initial'
import { COURSES } from '@/shared/lessons'
import { useApp } from '@/store'
import { App } from './App'
import { goToModule } from './navigation'

// Оболочку проверяем без настоящих разделов: у них свои тесты.
const trouble = vi.hoisted(() => ({ on: false }))
vi.mock('@/modules/path', () => ({ default: () => <p>путь админа</p> }))
vi.mock('@/modules/packets', () => ({ default: () => <p>раздел пакетов</p> }))
vi.mock('@/modules/subnets', () => ({ default: () => <p>раздел подсетей</p> }))
vi.mock('@/modules/cheatsheet', () => ({ default: () => <p>раздел шпаргалки</p> }))
vi.mock('@/modules/devops', () => ({ default: () => <p>путь DevOps</p> }))
vi.mock('@/modules/terminal', () => ({ default: () => <p>раздел терминала</p> }))
vi.mock('@/modules/winbox', () => ({
  default: () => {
    if (trouble.on) throw new Error('раздел упал')
    return <p>раздел WinBox</p>
  },
}))

// jsdom пока не умеет показывать dialog.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
HTMLDialogElement.prototype.close = function () {
  this.open = false
}

const app = () => useApp.getState()
const tabs = () => within(screen.getByRole('navigation', { name: 'Разделы' }))
const tab = (name: RegExp) => tabs().getByRole('link', { name })
const track = (name: string) => within(screen.getByRole('navigation', { name: 'Направление' })).getByRole('link', { name })
const hash = async (value: string) => {
  await act(async () => {
    location.hash = value
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

beforeEach(() => {
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
  trouble.on = false
  location.hash = ''
})

describe('вкладки и адрес', () => {
  it('без адреса открывает первый раздел, а вкладки ведут по ссылкам', async () => {
    render(<App />)
    expect(await screen.findByText('путь админа')).toBeInTheDocument()
    expect(tab(/Путь админа/)).toHaveAttribute('aria-current', 'page')
    expect(tabs().getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['#/path', '#/packets', '#/subnets', '#/winbox', '#/cheatsheet'])
  })

  it('следует за адресом: закладка, «Назад» и переход из другого раздела', async () => {
    await hash('#/subnets')
    render(<App />)
    expect(await screen.findByText('раздел подсетей')).toBeInTheDocument()
    expect(document.title).toBe('Стенд подсетей и VLAN — Сеть на пальцах')
    await act(async () => goToModule('winbox'))
    expect(await screen.findByText('раздел WinBox')).toBeInTheDocument()
    expect(tab(/Тренажёр WinBox/)).toHaveAttribute('aria-current', 'page')
    expect(screen.getAllByRole('link', { current: 'page' })).toHaveLength(1)
    await hash('#/path/mask')
    expect(await screen.findByText('путь админа')).toBeInTheDocument()
    await hash('#/неизвестно')
    expect(await screen.findByText('путь админа')).toBeInTheDocument()
  })
})

describe('направления', () => {
  it('переключатель меняет разделы, а при возврате открывает то место, где остановились', async () => {
    await hash('#/winbox')
    render(<App />)
    expect(await screen.findByText('раздел WinBox')).toBeInTheDocument()
    expect(track('DevOps')).toHaveAttribute('href', '#/devops')
    await hash('#/devops')
    expect(await screen.findByText('путь DevOps')).toBeInTheDocument()
    expect(tabs().getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['#/devops', '#/terminal', '#/git', '#/delivery', '#/cluster', '#/oncall', '#/notes'])
    expect(track('DevOps')).toHaveAttribute('aria-current', 'true')
    expect(track('Сети')).toHaveAttribute('href', '#/winbox')
    await hash('#/terminal')
    expect(document.title).toBe('Сервер и терминал — DevOps на пальцах')
  })

  it('без адреса приложение открывается в том направлении, где были в прошлый раз', async () => {
    useApp.setState({ track: 'devops' })
    render(<App />)
    expect(await screen.findByText('путь DevOps')).toBeInTheDocument()
  })
})

it('упавший раздел не роняет остальные и открывается заново', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  trouble.on = true
  await hash('#/winbox')
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Раздел не открылся')
  await hash('#/cheatsheet')
  expect(await screen.findByText('раздел шпаргалки')).toBeInTheDocument()
  await hash('#/winbox')
  trouble.on = false
  fireEvent.click(await screen.findByRole('button', { name: 'Попробовать снова' }))
  expect(await screen.findByText('раздел WinBox')).toBeInTheDocument()
  log.mockRestore()
})

describe('прогресс', () => {
  const start = async () => {
    useApp.setState({ version: 'v7', config: stateAfter('nat', 'v7'), completed: { 'base:v7': true, 'dhcp:v7': true, 'base:v6': true }, lessonsDone: { network: true, 'devops-what': true }, lastLesson: { net: 'mask', devops: 'http' }, solvedTickets: { names: true }, worksDone: { 'look-around': true } })
    app().setPackets({ scenarioId: 'arp', step: 2 })
    render(<App />)
    await screen.findByText('путь админа')
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить прогресс' }))
    return within(screen.getByRole('dialog', { name: 'Сбросить прогресс?' }))
  }

  it('считается для выбранной версии RouterOS', async () => {
    await start()
    expect(screen.getByTitle('Пройдено квестов в RouterOS v7: 2 из 10')).toHaveTextContent('v7: 2 из 10')
    expect(screen.getByTitle(`Пройдено уроков: 1 из ${COURSES.net.lessons.length}`)).toBeInTheDocument()
    act(() => app().setVersion('v6'))
    expect(screen.getByTitle('Пройдено квестов в RouterOS v6: 1 из 10')).toBeInTheDocument()
  })

  it('без подтверждения не сбрасывается', async () => {
    const dialog = await start()
    fireEvent.click(dialog.getByRole('button', { name: 'Оставить как есть' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(app().completed).toHaveProperty('base:v7')
    expect(app().config.nat).toHaveLength(1)
  })

  it('после подтверждения уроки, квесты и роутер чистые, а версия, место в теории и второе направление на месте', async () => {
    const dialog = await start()
    fireEvent.click(dialog.getByRole('button', { name: 'Сбросить' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(app()).toMatchObject({ completed: {}, lessonsDone: { 'devops-what': true }, lastLesson: { devops: 'http' }, solvedTickets: {}, config: createInitialConfig(), past: [], windows: [], version: 'v7', packets: { scenarioId: 'arp', step: 2 }, worksDone: { 'look-around': true } })
    expect(app().lastLesson.net).toBeUndefined()
    expect(JSON.parse(localStorage.getItem('mikrotik-trainer') ?? '{}').state.completed).toEqual({})
  })

  it('в DevOps стирает только DevOps', async () => {
    useApp.setState({ completed: { 'base:v7': true }, lessonsDone: { network: true, 'devops-what': true }, worksDone: { 'look-around': true } })
    await hash('#/devops')
    render(<App />)
    await screen.findByText('путь DevOps')
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить прогресс' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Сбросить прогресс?' })).getByRole('button', { name: 'Сбросить' }))
    expect(app()).toMatchObject({ completed: { 'base:v7': true }, lessonsDone: { network: true }, worksDone: {} })
    expect(app().lessonsDone['devops-what']).toBeUndefined()
  })
})

describe('память браузера', () => {
  it('сохранение первой версии не пропадает: пройденное на месте, роутеру добавлено недостающее', async () => {
    const { users: _users, services: _services, queues: _queues, firmware: _firmware, ...old } = stateAfter('nat', 'v6')
    localStorage.setItem('mikrotik-trainer', JSON.stringify({ state: { version: 'v6', config: old, completed: { 'base:v6': true }, activeQuest: null }, version: 1 }))
    await useApp.persist.rehydrate()
    expect(app().completed).toEqual({ 'base:v6': true })
    expect(app().config.nat).toHaveLength(1)
    expect(app().config.users).toEqual(createInitialConfig().users)
    expect(app().lessonsDone).toEqual({})
  })

  it('сохранение второй версии: уроки сетей на месте, последний урок и лучший результат отнесены к сетям', async () => {
    localStorage.setItem('mikrotik-trainer', JSON.stringify({ state: { version: 'v7', config: createInitialConfig(), completed: {}, activeQuest: null, activeTicket: null, solvedTickets: { names: true }, lessonsDone: { mask: true }, lastLesson: 'gateway', examBest: 0.8 }, version: 2 }))
    await useApp.persist.rehydrate()
    expect(app()).toMatchObject({ version: 'v7', lessonsDone: { mask: true }, solvedTickets: { names: true }, lastLesson: { net: 'gateway' }, examBest: { net: 0.8 }, track: 'net', worksDone: {} })
  })
})
