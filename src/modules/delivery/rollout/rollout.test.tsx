import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useApp } from '@/store'
import RolloutStand from './index'

beforeEach(() => {
  vi.useFakeTimers()
  sessionStorage.clear()
  useApp.setState({ worksDone: {} })
  render(<RolloutStand />)
})
afterEach(() => vi.useRealTimers())

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }))
/** Учебные секунды при скорости ×2. */
const seconds = (count: number) => {
  for (let step = 0; step < count; step++) act(() => vi.advanceTimersByTime(500))
}
const works = () => useApp.getState().worksDone
const status = () => screen.getByRole('status').textContent
const row = (name: RegExp) => screen.getByRole('row', { name }).textContent

describe('стенд «Выкатка»', () => {
  it('остановить и заменить: новая у всех, но цель не взята', () => {
    press('Выкатить')
    seconds(20)
    expect(status()).toContain('Новая версия у всех. 30 ошибок')
    expect(row(/^Остановить и заменить/)).toContain('30')
    expect(works()['rollout-zero']).toBeUndefined()
  })

  it('по частям с проверкой - ни одной ошибки, без проверки - десятки', () => {
    pick('По частям')
    press('Выкатить')
    seconds(35)
    expect(status()).toContain('ошибок ни одной')
    expect(works()['rollout-zero']).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Проверка здоровья' }))
    press('Выкатить')
    seconds(20)
    expect(status()).toContain('Включи проверку здоровья')
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3)
  })

  it('канарейка показала ошибку, откат за секунду - цель взята', () => {
    pick('Канарейка')
    pick('Ошибка каждому третьему')
    press('Выкатить')
    seconds(30)
    expect(status()).toContain('Канарейка показала беду')
    press('Откатить')
    seconds(12)
    expect(status()).toMatch(/Вернулись на 1\.4\.2.*Канарейку убрали за 1 с/)
    expect(works()['rollout-canary']).toBe(true)
  })

  it('пустил плохую версию всем - откат уже не засчитан', () => {
    pick('Канарейка')
    pick('Ошибка каждому третьему')
    press('Выкатить')
    seconds(30)
    press('Пустить всех')
    seconds(25)
    expect(status()).toContain('Ошибается весь магазин')
    press('Откатить')
    seconds(35)
    expect(status()).toContain('Вернулись на 1.4.2')
    expect(works()['rollout-canary']).toBeUndefined()
  })

  it('время можно отмотать и откатить раньше', () => {
    pick('Две сцены')
    pick('Ошибка каждому третьему')
    press('Выкатить')
    seconds(30)
    fireEvent.change(screen.getByRole('slider'), { target: { value: '10' } })
    press('Откатить')
    seconds(12)
    expect(row(/^Две сцены/)).toContain('1 с')
    expect(status()).toContain('Вернулись на 1.4.2')
  })
})
