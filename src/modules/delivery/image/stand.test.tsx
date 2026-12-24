import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it } from 'vitest'
import { useApp } from '@/store'
import ImageStand from '.'

beforeEach(() => {
  sessionStorage.clear()
  act(() => useApp.setState({ worksDone: {} }))
})

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
/** Сборка с показом шагов; ждать её до конца тесту незачем. */
const make = async () => {
  await press('Собрать')
  await press('К итогу')
}
const done = () => Object.keys(useApp.getState().worksDone)

it('правка кода: сначала долго, после перестановки строк быстро, и цель отмечена', async () => {
  render(<ImageStand />)
  expect(screen.getByText(/Заново соберётся 3 слоя из 5/)).toBeInTheDocument()
  await make()
  expect(screen.getByText(/Слой с кодом новый/)).toBeInTheDocument()
  expect(done()).toEqual([])

  const down = screen.getByRole('button', { name: 'Опустить строку COPY . .' })
  await userEvent.click(down)
  await userEvent.click(down)
  // Строка уехала, а кнопка осталась под рукой: с клавиатуры её можно жать дальше.
  expect(down).toHaveFocus()
  await make()
  expect(done()).toEqual([])
  await make()
  expect(screen.getByText(/Библиотеки взяты готовыми/)).toBeInTheDocument()
  expect(done()).toEqual(['image-fast'])
})

it('пока сборка идёт, цель ещё не засчитана, а итог появляется в конце', async () => {
  render(<ImageStand />)
  await press('Собрать')
  expect(screen.queryByText('запускается')).not.toBeInTheDocument()
  await press('К итогу')
  expect(screen.getByText('запускается')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Ответ docker build' })).getByText(/^\[\+\] Building/)).toHaveTextContent('FINISHED')
})

it('pip выше списка: сборка честно падает, образа нет', async () => {
  render(<ImageStand />)
  const up = screen.getByRole('button', { name: /^Поднять строку RUN pip install/ })
  await userEvent.click(up)
  await userEvent.click(up)
  await make()
  expect(screen.getByText('здесь сборка сломалась')).toBeInTheDocument()
  expect(screen.getByText('образа нет')).toBeInTheDocument()
  expect(screen.getByText(/Could not open requirements file/)).toBeInTheDocument()
})

it('лёгкий образ: slim, .dockerignore и два этапа вместе', async () => {
  render(<ImageStand />)
  await userEvent.click(screen.getByRole('radio', { name: 'slim' }))
  await userEvent.click(screen.getByRole('checkbox', { name: /dockerignore/ }))
  await make()
  expect(done()).toEqual([])
  await userEvent.click(screen.getByRole('checkbox', { name: 'сборка в два этапа' }))
  await make()
  expect(done()).toEqual(['image-slim'])
  expect(screen.getByText(/Лишнего в образе нет/)).toBeInTheDocument()
})
