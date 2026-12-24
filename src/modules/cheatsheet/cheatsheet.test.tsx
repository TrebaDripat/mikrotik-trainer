import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { stateAfter } from '@/core/router/presets'
import { useApp } from '@/store'
import type { WbWindow } from '@/store/winbox'
import CheatsheetModule from './index'
import { useCheatsheet } from './store'

const app = () => useApp.getState()
const windowOf = (defId: string, kind: WbWindow['kind'] = 'window'): WbWindow => ({ key: `${kind}:${defId}`, kind, defId, x: 0, y: 0, z: 1, maximized: false, tab: '', selected: null, itemId: null, draft: {}, touched: [] })

beforeEach(() => {
  localStorage.clear()
  location.hash = '#/cheatsheet'
  useApp.setState(useApp.getInitialState(), true)
  useCheatsheet.setState({ ...useCheatsheet.getInitialState(), section: 'moves' }, true)
})

describe('куда переехали кнопки', () => {
  it('ищет по мере ввода и честно говорит, что ничего нет', async () => {
    const user = userEvent.setup()
    render(<CheatsheetModule />)
    const search = screen.getByRole('searchbox', { name: 'Поиск по таблицам' })
    await user.type(search, 'пароль вайфай')
    expect(screen.getByRole('rowheader', { name: 'Пароль Wi-Fi' })).toBeInTheDocument()
    expect(screen.queryByRole('rowheader', { name: 'VRF' })).not.toBeInTheDocument()
    await user.clear(search)
    await user.type(search, 'кофеварка')
    expect(screen.getByText(/По запросу «кофеварка» ничего нет/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Очистить поиск' }))
    expect(screen.getByRole('rowheader', { name: 'VRF' })).toBeInTheDocument()
  })

  it('подсказывает, что строка нашлась в другой группе', async () => {
    const user = userEvent.setup()
    render(<CheatsheetModule />)
    await user.click(screen.getByRole('radio', { name: 'Маршруты' }))
    await user.type(screen.getByRole('searchbox'), 'пароль')
    await user.click(screen.getByRole('button', { name: 'Искать во всех группах' }))
    expect(screen.getByRole('rowheader', { name: 'Пароль Wi-Fi' })).toBeInTheDocument()
  })

  it('открывает окно нужной версии и убирает окна прошлой', async () => {
    const user = userEvent.setup()
    app().setWindows(() => [windowOf('wireless'), windowOf('bridge'), windowOf('wlan', 'dialog')])
    render(<CheatsheetModule />)
    await user.click(screen.getByRole('button', { name: 'v7: Пароль Wi-Fi, WiFi > Security в тренажёре' }))
    expect(app().version).toBe('v7')
    expect(app().pendingWindow).toEqual({ windowId: 'wifi', tabId: 'security' })
    expect(app().windows.map((w) => w.key)).toEqual(['window:bridge'])
    expect(location.hash).toBe('#/winbox')
  })
})

describe('диагностика глазами', () => {
  const steps = () => screen.getAllByRole('listitem')
  const openTroubles = async () => {
    const user = userEvent.setup()
    const view = render(<CheatsheetModule />)
    await user.click(screen.getByRole('radio', { name: 'Диагностика глазами' }))
    return { user, view }
  }

  it('отметка сворачивает пункт, двигает ленту и переживает уход в другой раздел', async () => {
    const { user, view } = await openTroubles()
    expect(within(steps()[0]!).getByText('Начни отсюда')).toBeInTheDocument()
    await user.click(within(steps()[0]!).getByRole('checkbox'))
    expect(within(steps()[1]!).getByText('Ты здесь')).toBeInTheDocument()
    expect(within(steps()[0]!).queryByRole('img')).not.toBeInTheDocument()
    view.unmount()
    render(<CheatsheetModule />)
    expect(screen.getByText('Проверено 1 из 8')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Сбросить отметки' }))
    expect(screen.getByText('Проверено 0 из 8')).toBeInTheDocument()
  })

  it('показывает, что сейчас на роутере тренажёра', async () => {
    const { user } = await openTroubles()
    expect(steps()[2]).toHaveTextContent('В тренажёре сейчас: нет — список пуст')
    app().loadConfig(stateAfter('base', 'v6'))
    await screen.findByText(/галочка стоит, сервер/)
    expect(steps()[2]).toHaveTextContent('В тренажёре сейчас: есть — bound, 203.0.113.10/24')
    expect(steps()[3]).toHaveTextContent('флаги DAS')
    await user.click(screen.getByRole('radio', { name: 'RouterOS v7' }))
    expect(steps()[3]).toHaveTextContent('флаги DAd')
  })
})
