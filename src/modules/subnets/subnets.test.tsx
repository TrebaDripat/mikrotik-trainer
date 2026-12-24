import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useApp } from '@/store'
import SubnetsModule from './index'

const start = useApp.getState().subnets
const open = (patch: Partial<typeof start>) => {
  useApp.setState({ subnets: { ...start, ...patch } })
  render(<SubnetsModule />)
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
/** Шаги идут цепочкой таймеров: следующий ставится только после перерисовки. */
const play = (steps: number, ms: number) => {
  for (let step = 0; step < steps; step++) wait(ms)
}

describe('подсети', () => {
  const row = (name: string) => within(screen.getByRole('table')).getByRole('rowheader', { name }).closest('tr')!

  it('ползунок ставит стены: меняются заголовок, соседи и числа комнаты', () => {
    open({})
    expect(row('Роутер')).toHaveTextContent('напрямую')
    fireEvent.change(screen.getByRole('slider', { name: 'Маска подсети' }), { target: { value: '26' } })
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Маска /26: 4 комнаты по 62 места')
    expect(row('Роутер')).toHaveTextContent('выхода нет')
    expect(row('Телевизор')).toHaveTextContent('напрямую')
    expect(screen.getByText('255.255.255.192')).toBeInTheDocument()
    expect(screen.getByText('192.168.88.193/26')).toBeInTheDocument()
  })

  it('новое число переводит устройство в другую комнату, а служебный адрес объясняет ошибку', () => {
    open({ prefix: 26 })
    const field = within(row('Принтер')).getByRole('spinbutton')
    fireEvent.change(field, { target: { value: '200' } })
    // Пока число дописывают, устройство стоит на месте.
    expect(useApp.getState().subnets.octets.printer).toBe(77)
    wait(500)
    expect(row('Принтер')).toHaveTextContent('напрямую')

    fireEvent.change(field, { target: { value: '64' } })
    fireEvent.blur(field)
    expect(screen.getByRole('status')).toHaveTextContent('адрес .64 — табличка на двери')

    fireEvent.change(field, { target: { value: '300' } })
    wait(500)
    expect(screen.getByRole('status')).toHaveTextContent('от 0 до 255')
    expect(useApp.getState().subnets.octets.printer).toBe(64)
  })
})

describe('VLAN', () => {
  it('щелчок по порту меняет строку WinBox и убирает прежний полёт', () => {
    open({ section: 'vlan' })
    const ports = () => screen.getAllByRole('table', { name: 'Bridge, вкладка Ports' })[0]!
    fireEvent.click(screen.getByRole('button', { name: 'Отправить пакет' }))
    play(4, 1500)
    expect(screen.getByText(/пришёл обычный пакет/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^Порт ether2, ПК бухгалтера/ }))
    expect(within(ports()).getByRole('row', { name: 'ether2 20' })).toBeInTheDocument()
    expect(screen.queryByText(/пришёл обычный пакет/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Отправить пакет' }))
    play(4, 1500)
    expect(screen.getByText(/Наклейка оранжевая, а порт ether2 — синий/)).toBeInTheDocument()
  })
})

describe('лаборатория ошибок', () => {
  const verdict = (name: string) => screen.getByRole('region', { name })

  it('без DNS ping работает, а сайт нет; «Починить» возвращает оба', () => {
    open({ section: 'errors' })
    fireEvent.click(screen.getByRole('radio', { name: 'Не указан DNS' }))
    expect(verdict('ping 8.8.8.8')).toHaveTextContent('пакет в пути')
    play(10, 750)
    expect(verdict('ping 8.8.8.8')).toHaveTextContent('Reply from 8.8.8.8')
    expect(verdict('Открыть site.example')).toHaveTextContent('could not find host site.example')

    fireEvent.click(screen.getByRole('button', { name: 'Починить' }))
    play(10, 750)
    expect(verdict('Открыть site.example')).toHaveTextContent('страница открылась')
  })
})
