import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it } from 'vitest'
import { useApp } from '@/store'
import InfraStand from '.'

beforeEach(() => {
  sessionStorage.clear()
  act(() => useApp.setState({ worksDone: {} }))
})

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const log = () => within(screen.getByRole('log', { name: 'Ответ Terraform' }))
const done = () => Object.keys(useApp.getState().worksDone).sort()

/** Два сервера и база: план, apply, yes. */
async function raise() {
  render(<InfraStand />)
  await press('Добавить сервер')
  await userEvent.click(screen.getByRole('checkbox', { name: 'База' }))
  await press('apply')
  await press('yes')
  await press('К итогу')
}

it('план рисует пунктиром и ничего не строит, а yes поднимает облако', async () => {
  render(<InfraStand />)
  await press('Добавить сервер')
  await userEvent.click(screen.getByRole('checkbox', { name: 'База' }))
  await press('plan')
  expect(log().getByText('Plan: 16 to add, 0 to change, 0 to destroy.')).toBeInTheDocument()
  expect(screen.getAllByText('создадут').length).toBeGreaterThan(2)
  expect(done()).toEqual([])
  expect(screen.getByText(/Пока пусто/)).toBeInTheDocument()

  await press('apply')
  await press('yes')
  await press('К итогу')
  expect(log().getByText('Apply complete! Resources: 16 added, 0 changed, 0 destroyed.')).toBeInTheDocument()
  expect(screen.getByRole('rowheader', { name: 'aws_instance.shop[1]' })).toBeInTheDocument()
  expect(done()).toEqual(['infra-first'])
})

it('ответ «нет» оставляет облако как было', async () => {
  render(<InfraStand />)
  await press('apply')
  await press('нет')
  expect(log().getByText('Apply cancelled.')).toBeInTheDocument()
  expect(screen.getByText(/Пока пусто/)).toBeInTheDocument()
})

it('правку коллеги видно в плане, и её можно записать в код', async () => {
  await raise()
  await press('Коллега поправил руками')
  expect(screen.getByText(/Илья, разработчик/)).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Размер сервера' })).toHaveValue('t3.micro')
  await press('plan')
  expect(log().getAllByText(/instance_type = "t3.small" -> "t3.micro"/)).toHaveLength(2)
  await press('Записать правку в код')
  expect(screen.getByRole('combobox', { name: 'Размер сервера' })).toHaveValue('t3.small')
  expect(done()).toEqual(['infra-first'])
  await press('plan')
  expect(log().getByText('No changes. Your infrastructure matches the configuration.')).toBeInTheDocument()
  expect(done()).toEqual(['infra-drift', 'infra-first'])
})

it('правку коллеги можно и откатить: apply возвращает облако к коду', async () => {
  await raise()
  await press('Коллега поправил руками')
  await press('plan')
  await press('Вернуть как в коде')
  await press('yes')
  await press('К итогу')
  expect(log().getByText('Apply complete! Resources: 0 added, 2 changed, 0 destroyed.')).toBeInTheDocument()
  expect(done()).toEqual(['infra-drift', 'infra-first'])
})

it('другое имя базы: предупреждение до yes и пустая база после', async () => {
  await raise()
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Имя базы' }), 'store')
  await press('plan')
  expect(screen.getByText(/пропадут 2048 заказов/)).toBeInTheDocument()
  await press('apply')
  await press('yes')
  await press('К итогу')
  expect(screen.getByText('пусто: 0 заказов')).toBeInTheDocument()
})

it('выключенная сеть: Terraform останавливается на ошибке в тексте', async () => {
  render(<InfraStand />)
  await userEvent.click(screen.getByRole('checkbox', { name: 'Сеть' }))
  await press('plan')
  expect(log().getByText('Error: Reference to undeclared resource')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'yes' })).not.toBeInTheDocument()
})
