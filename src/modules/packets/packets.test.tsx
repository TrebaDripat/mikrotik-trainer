import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { MAC } from '@/shared/net/plan'
import { useApp } from '@/store'
import PacketsModule from '.'
import { SCENARIOS } from './scenarios'

const heading = (text: string) => screen.getByRole('heading', { level: 3, name: text })
const scene = () => screen.getByRole('region', { name: 'Сцена' })
const parcel = () => screen.getByRole('group', { name: /^Посылка/ })
const steps = (id: string) => SCENARIOS.find((scenario) => scenario.id === id)!.steps

beforeEach(() => {
  act(() => useApp.getState().setPackets({ scenarioId: 'dhcp', step: 0, dhcpReply: 'all' }))
})

describe('раздел «Визуальная теория пакетов»', () => {
  it('стрелки листают шаги, пробел пускает и ставит на паузу', async () => {
    const user = userEvent.setup()
    render(<PacketsModule />)
    expect(heading(steps('dhcp')[0]!.title)).toBeInTheDocument()
    await user.keyboard('{ArrowRight}')
    expect(heading(steps('dhcp')[1]!.title)).toBeInTheDocument()
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(heading(steps('dhcp')[0]!.title)).toBeInTheDocument()
    await user.keyboard(' ')
    expect(screen.getByRole('button', { name: 'Пауза' })).toBeInTheDocument()
    await user.keyboard(' ')
    expect(screen.getByRole('button', { name: 'Пуск' })).toBeInTheDocument()
  })

  it.each(SCENARIOS.map((scenario) => scenario.id))('%s: шаг при возврате назад такой же, как при движении вперёд', async (scenarioId) => {
    const user = userEvent.setup()
    act(() => useApp.getState().setPackets({ scenarioId }))
    render(<PacketsModule />)
    const forward: (string | null)[] = []
    for (const _ of steps(scenarioId)) {
      forward.push(scene().textContent)
      await user.keyboard('{ArrowRight}')
    }
    const back: (string | null)[] = []
    for (const _ of steps(scenarioId)) {
      back.unshift(scene().textContent)
      await user.keyboard('{ArrowLeft}')
    }
    expect(back).toEqual(forward)
    expect(new Set(forward).size).toBe(forward.length)
  })

  it('переключатель ответа роутера меняет адресата Offer и убирает копию у камеры', async () => {
    const user = userEvent.setup()
    act(() => useApp.getState().setPackets({ step: 1 }))
    render(<PacketsModule />)
    expect(parcel()).toHaveTextContent(MAC.broadcast)
    expect(within(scene()).getByText('не мне')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'лично ноутбуку' }))
    expect(parcel()).toHaveTextContent(MAC.laptop)
    expect(parcel()).not.toHaveTextContent(MAC.broadcast)
    expect(within(scene()).queryByText('не мне')).not.toBeInTheDocument()
  })

  it('новый сценарий начинается с первого шага, и стрелки сразу листают его шаги', async () => {
    const user = userEvent.setup()
    act(() => useApp.getState().setPackets({ step: 3 }))
    render(<PacketsModule />)
    await user.click(screen.getByRole('radio', { name: 'Выход в интернет (masquerade)' }))
    expect(heading(steps('masquerade')[0]!.title)).toBeInTheDocument()
    await user.keyboard('{ArrowRight}')
    expect(heading(steps('masquerade')[1]!.title)).toBeInTheDocument()
  })

  it('переклейка: старый адрес зачёркнут, новый на месте, роутер записал строчку', () => {
    act(() => useApp.getState().setPackets({ scenarioId: 'masquerade', step: 1 }))
    render(<PacketsModule />)
    expect(within(parcel()).getByRole('deletion')).toHaveTextContent('192.168.88.254:51514')
    expect(within(parcel()).getByRole('insertion')).toHaveTextContent('203.0.113.10:51514')
    expect(within(scene()).getByText('Роутер записал')).toBeInTheDocument()
  })
})
