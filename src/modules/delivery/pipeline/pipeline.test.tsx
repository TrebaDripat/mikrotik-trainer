import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useApp } from '@/store'
import PipelineStand from './index'

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  useApp.setState({ worksDone: {} })
  render(<PipelineStand />)
})
afterEach(() => vi.useRealTimers())

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const flip = (...names: string[]) => names.forEach((name) => fireEvent.click(screen.getByRole('switch', { name: `Этап «${name}»` })))
/** Следующий шаг ленты заводится только после перерисовки, поэтому время идёт маленькими кусками. */
const arrive = () => {
  for (let step = 0; step < 24; step++) act(() => vi.advanceTimersByTime(430))
}
const done = () => useApp.getState().worksDone['pipeline-catch'] ?? false
const status = () => screen.getByRole('status').textContent

describe('стенд «Конвейер»', () => {
  it('включил все проверки, отправил стопку - цель взята', () => {
    flip('Проверка текста', 'Поиск секретов', 'Тесты', 'Проверка образа', 'Staging')
    press('Отправить все')
    expect(done()).toBe(false)
    arrive()
    expect(done()).toBe(true)
    // Медленная дошла и тут: её не видит ни один этап.
    expect(screen.getByText('4,5 секунды')).toBeInTheDocument()
  })

  it('без тестов неверная скидка у покупателей, и видно, во что она обошлась', () => {
    flip('Проверка текста', 'Поиск секретов', 'Проверка образа', 'Staging')
    press('Отправить все')
    arrive()
    expect(done()).toBe(false)
    expect(status()).toContain('«Неверная скидка» у покупателей')
    const seen = within(screen.getByRole('region', { name: 'Что увидели покупатели' }))
    expect(seen.getByText('К оплате 990')).toBeInTheDocument()
    expect(seen.getByText('6 ч работы')).toBeInTheDocument()
  })

  it('правка останавливается там, где её поймали, и журнал говорит словами программы', () => {
    flip('Проверка текста')
    press('Отправить эту')
    arrive()
    expect(status()).toContain('снята с ленты на этапе «Проверка текста»')
    const journal = within(screen.getByRole('region', { name: 'Журнал этапа' }))
    expect(journal.getByText('F821 Undefined name `ordr_id`')).toBeInTheDocument()
    expect(journal.getByText(/Ошибка стоила Илье/)).toBeInTheDocument()
  })

  it('переставил этапы - правки вернулись в стопку, а файл поменялся', () => {
    press('Отправить эту')
    arrive()
    flip('Проверка текста')
    expect(status()).toContain('Лента поменялась')
    const file = within(screen.getByRole('region', { name: 'Конвейер текстом' }))
    expect(file.getByText('ruff check .', { exact: false })).toBeInTheDocument()
    expect(file.getByText('needs: build', { exact: false })).toBeInTheDocument()
    press('«Проверка текста»: раньше')
    expect(file.queryByText('needs: build', { exact: false })).toBeNull()
  })
})
