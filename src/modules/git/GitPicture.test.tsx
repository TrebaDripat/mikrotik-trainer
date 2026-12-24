import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { useGit } from './bench'
import { GitPicture } from './GitPicture'

const run = (...lines: string[]) => lines.forEach((line) => useGit.getState().enter(line))

beforeEach(() => {
  sessionStorage.clear()
  useGit.getState().begin('git-branch')
})

it('кнопка у файла ничего не делает сама: вставляет команду в строку терминала', () => {
  run('echo привет > hello.txt')
  render(<GitPicture />)
  const before = useGit.getState().state
  fireEvent.click(screen.getByRole('button', { name: 'Добавить в индекс' }))
  expect(useGit.getState().draft).toBe('git add hello.txt')
  expect(useGit.getState().state).toBe(before)
})

it('у чужой ветки есть кнопка «Переключиться», у своей нет', () => {
  run('git switch -c sale')
  render(<GitPicture />)
  const buttons = screen.getAllByRole('button', { name: 'Переключиться' })
  expect(buttons).toHaveLength(1)
  fireEvent.click(buttons[0]!)
  expect(useGit.getState().draft).toBe('git switch main')
})

it('щелчок по коммиту открывает карточку: кто, что поменял и команда git show', () => {
  render(<GitPicture />)
  fireEvent.click(screen.getByRole('button', { name: /Коммит «Главная страница»/ }))
  const card = within(screen.getByRole('region', { name: 'Подробности' }))
  expect(card.getByText(/Илья/)).toBeInTheDocument()
  expect(card.getByText('index.html')).toBeInTheDocument()
  fireEvent.click(card.getByRole('button', { name: /То же в терминале/ }))
  expect(useGit.getState().draft).toMatch(/^git show [0-9a-f]{7}$/)
  expect(screen.queryByRole('region', { name: 'Подробности' })).toBeNull()
})

it('номер потерянного коммита карточка не выдаёт: за ним идут в reflog', () => {
  useGit.getState().begin('git-detached')
  render(<GitPicture />)
  fireEvent.click(screen.getByRole('button', { name: /Коммит «Округляю сумму», потерян/ }))
  expect(screen.getByRole('button', { name: /git reflog/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /git show/ })).toBeNull()
})

it('для чтения с экрана есть одна фраза о том, где ты и что не сохранено', () => {
  run('echo привет > hello.txt')
  render(<GitPicture />)
  expect(screen.getByRole('status')).toHaveTextContent('Ветка main, 3 коммита. В папке правок: 1, в индексе: 0.')
})
