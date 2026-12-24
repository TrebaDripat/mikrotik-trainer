import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { updateItem } from '@/core/router/edit'
import { stateAfter, stateBefore } from '@/core/router/presets'
import type { RosVersion } from '@/core/router/types'
import type { QuestId } from '@/shared/quests'
import { useApp } from '@/store'
import { LiveMap } from './LiveMap'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('framer-motion', async (original) => ({ ...(await original<typeof import('framer-motion')>()), useReducedMotion: () => motion.reduced }))

const app = () => useApp.getState()
const node = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}:`) })
const result = () => screen.getByRole('status')

/** Каждый кадр показа ставит таймер следующего, поэтому время двигаем шагами. */
function pass(ms: number) {
  for (let left = ms; left > 0; left -= 50) act(() => vi.advanceTimersByTime(50))
}
const watchToTheEnd = () => pass(12_000)

function finishQuest(id: QuestId, version: RosVersion = 'v6') {
  act(() => {
    app().setVersion(version)
    app().loadConfig(stateBefore(id, version))
    app().beginQuest(id, version)
  })
  act(() => {
    app().changeConfig(() => stateAfter(id, version))
    app().completeQuest()
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
  motion.reduced = false
})
afterEach(() => vi.useRealTimers())

describe('после квеста', () => {
  it('пакет бежит сразу, узел загорается, а строка говорит, что проверено', () => {
    render(<LiveMap />)
    expect(node('Интернет')).toHaveAccessibleName(/ещё не настроено/)
    finishQuest('nat')
    expect(screen.getByText('Проверяю: ноутбук открывает сайт')).toBeInTheDocument()
    expect(node('Интернет')).toHaveAccessibleName(/проверяю/)
    expect(result()).toBeEmptyDOMElement()
    watchToTheEnd()
    expect(node('Интернет')).toHaveAccessibleName(/работает/)
    expect(result()).toHaveTextContent('Ноутбук открывает site.example')
    expect(screen.queryByText(/^Проверяю/)).toBeNull()
  })

  it('изоляция гостей — это успех, а не обрыв', () => {
    render(<LiveMap />)
    finishQuest('vlan', 'v7')
    watchToTheEnd()
    expect(node('Гость')).toHaveAccessibleName(/работает/)
    expect(result()).toHaveTextContent('Гость открывает site.example')
    expect(result()).toHaveTextContent('Гость не может открыть ни ноутбук, ни камеру')
    expect(result()).not.toHaveTextContent('Что сделать')
  })

  it('квест, пройденный до появления схемы, не проигрывается заново', () => {
    finishQuest('nat')
    render(<LiveMap />)
    pass(200)
    expect(screen.queryByText(/^Проверяю/)).toBeNull()
    expect(node('Интернет')).toHaveAccessibleName(/работает/)
  })

  it('после сброса прогресса счёт квестов начинается сначала, и схема это замечает', () => {
    render(<LiveMap />)
    finishQuest('base')
    watchToTheEnd()
    act(() => app().resetProgress())
    finishQuest('base')
    expect(app().lastCompleted?.seq).toBe(1)
    expect(screen.getByText('Проверяю: роутер выходит в интернет')).toBeInTheDocument()
  })

  it('следующий квест посреди показа снимает его: роутер уже другой', () => {
    render(<LiveMap />)
    finishQuest('nat')
    pass(500)
    act(() => app().loadConfig(stateBefore('forward', 'v6')))
    expect(screen.queryByText(/^Проверяю/)).toBeNull()
    watchToTheEnd()
    expect(result()).toBeEmptyDOMElement()
  })
})

describe('щелчок по узлу', () => {
  it('показывает, где пакет остановился и куда идти', () => {
    act(() => app().loadConfig(stateBefore('nat', 'v6')))
    render(<LiveMap />)
    fireEvent.click(node('Интернет'))
    watchToTheEnd()
    expect(result()).toHaveTextContent(/серому адресу 192\.168\.88\.254 никто не ответит/)
    expect(result()).toHaveTextContent('Что сделать: IP > Firewall > NAT > «+»')
    // Ещё не настроено - не значит сломано.
    expect(node('Интернет')).toHaveAccessibleName(/ещё не настроено/)
  })

  it('без анимации путь загорается по шагам, а пакет не летает', () => {
    motion.reduced = true
    act(() => app().loadConfig(stateAfter('nat', 'v6')))
    const { container } = render(<LiveMap />)
    const lit = () => container.querySelectorAll('[data-lit]').length
    const packet = () => container.querySelector('[data-packet]')
    fireEvent.click(node('Интернет'))
    expect([lit(), packet()]).toEqual([0, null])
    pass(400)
    expect([lit(), packet()]).toEqual([1, null])
    pass(1100)
    expect([lit(), packet()]).toEqual([2, null])
    watchToTheEnd()
    expect(result()).toHaveTextContent('Ноутбук открывает site.example')
  })
})

describe('правка настроек', () => {
  const breakNat = () => act(() => app().changeConfig((config) => updateItem(config, 'nat', 'nat:1', { disabled: true })))

  it('узел краснеет без анимации, рядом причина; починка и Undo возвращают зелёный', () => {
    act(() => app().loadConfig(stateAfter('nat', 'v6')))
    render(<LiveMap />)
    breakNat()
    expect(node('Интернет')).toHaveAccessibleName(/сломалось/)
    expect(result()).toHaveTextContent('Сломалось: интернет. Роутер выпустил пакет, но не подменил адрес')
    act(() => app().undo())
    expect(node('Интернет')).toHaveAccessibleName(/работает/)
    expect(result()).toBeEmptyDOMElement()
  })

  it('старт квеста ничего не красит: прошлые успехи забыты', () => {
    act(() => app().loadConfig(stateAfter('nat', 'v6')))
    render(<LiveMap />)
    breakNat()
    act(() => app().loadConfig(stateBefore('dhcp', 'v6')))
    for (const name of ['Интернет', 'Ноутбук', 'Камера']) expect(node(name)).toHaveAccessibleName(/ещё не настроено/)
    expect(result()).toBeEmptyDOMElement()
  })
})
