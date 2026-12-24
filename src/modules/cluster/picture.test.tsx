import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { useCluster } from './bench'
import { ClusterPicture } from './ClusterPicture'
import { explainPod, podsOf } from './look'
import { kube } from './stage'

const bench = () => useCluster.getState()
const firstApi = () => podsOf(kube(bench().state), 'api')[0]!
const openCard = () => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`Под ${firstApi().name}`) }))
  return screen.getByRole('dialog', { name: `Под ${firstApi().name}` })
}

beforeEach(() => {
  act(() => bench().leave())
  render(<ClusterPicture />)
})

it('во время поломки карточка показывает только факты, после неё - причину', () => {
  act(() => bench().begin('kube-crash'))
  const card = openCard()
  expect(within(card).getByText(/^CrashLoopBackOff, 0\/1$/)).toBeInTheDocument()
  expect(card).not.toHaveTextContent('Программа запускается и падает')
  // Щелчок сразу готовит команду, которая ведёт к причине.
  expect(bench().draft).toBe(`kubectl logs ${firstApi().name} --previous`)

  act(() => bench().finish(true))
  expect(explainPod(firstApi(), kube(bench().state))).toContain('Программа запускается и падает')
  expect(screen.getByRole('dialog')).toHaveTextContent('Программа запускается и падает')
})

it('кнопки картинки меняют тот же кластер, с которым говорит kubectl', () => {
  act(() => bench().begin('kube-heal'))
  fireEvent.click(screen.getByRole('button', { name: 'Прибавить копию' }))
  act(() => bench().enter('kubectl get deploy api'))
  expect(bench().screen.at(-1)?.text).toMatch(/api\s+[34]\/4/)

  fireEvent.click(screen.getByRole('button', { name: 'Выключить сервер shop-3' }))
  expect(screen.getByRole('button', { name: 'Включить сервер shop-3' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Выключить сервер shop-1' }))
  act(() => bench().enter('kubectl get pods'))
  expect(bench().screen.at(-1)?.text).toContain('Unable to connect to the server')
  // Без управляющей части просить некого.
  expect(screen.getByRole('button', { name: 'Прибавить копию' })).toBeDisabled()
})
