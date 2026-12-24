import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { createInitialConfig } from '@/core/router/initial'
import { useApp } from '@/store'
import { App } from './App'
import { goToModule } from './navigation'

// Оболочку проверяем без настоящих разделов: у них свои тесты.
const trouble = vi.hoisted(() => ({ on: false }))
vi.mock('@/modules/packets', () => ({ default: () => <p>раздел пакетов</p> }))
vi.mock('@/modules/subnets', () => ({ default: () => <p>раздел подсетей</p> }))
vi.mock('@/modules/cheatsheet', () => ({ default: () => <p>раздел шпаргалки</p> }))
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
const tab = (name: RegExp) => screen.getByRole('link', { name })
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
    expect(await screen.findByText('раздел пакетов')).toBeInTheDocument()
    expect(tab(/теория пакетов/)).toHaveAttribute('aria-current', 'page')
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['#/packets', '#/subnets', '#/winbox', '#/cheatsheet'])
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
    await hash('#/неизвестно')
    expect(await screen.findByText('раздел пакетов')).toBeInTheDocument()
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
    useApp.setState({ version: 'v7', config: stateAfter('nat', 'v7'), completed: { 'base:v7': true, 'dhcp:v7': true, 'base:v6': true } })
    app().setPackets({ scenarioId: 'arp', step: 2 })
    render(<App />)
    await screen.findByText('раздел пакетов')
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить прогресс' }))
    return within(screen.getByRole('dialog', { name: 'Сбросить прогресс?' }))
  }

  it('считается для выбранной версии RouterOS', async () => {
    await start()
    expect(screen.getByTitle('Пройдено квестов в RouterOS v7: 2 из 6')).toHaveTextContent('v7: 2 из 6')
    act(() => app().setVersion('v6'))
    expect(screen.getByTitle('Пройдено квестов в RouterOS v6: 1 из 6')).toBeInTheDocument()
  })

  it('без подтверждения не сбрасывается', async () => {
    const dialog = await start()
    fireEvent.click(dialog.getByRole('button', { name: 'Оставить как есть' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(app().completed).toHaveProperty('base:v7')
    expect(app().config.nat).toHaveLength(1)
  })

  it('после подтверждения квесты и роутер чистые, а версия и место в теории на месте', async () => {
    const dialog = await start()
    fireEvent.click(dialog.getByRole('button', { name: 'Сбросить' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(app()).toMatchObject({ completed: {}, config: createInitialConfig(), past: [], windows: [], version: 'v7', packets: { scenarioId: 'arp', step: 2 } })
    expect(JSON.parse(localStorage.getItem('mikrotik-trainer') ?? '{}').state.completed).toEqual({})
  })
})
