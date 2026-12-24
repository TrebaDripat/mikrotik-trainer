import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetBenches } from '@/shared/bench/registry'
import { useApp } from '@/store'
import OncallModule from '.'
import { useShift } from './shift'

// Экран проверяем на своём маленьком происшествии: настоящие пишут отдельно, и их чисел этот тест знать не должен.
vi.mock('./catalog', async () => {
  const { SAMPLE } = await import('./sample.test-helper')
  return { INCIDENTS: { [SAMPLE.id]: SAMPLE } }
})

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const counted = () => useApp.getState().worksDone['bad-release']

beforeEach(() => {
  act(() => resetBenches())
  sessionStorage.clear()
  localStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe('дежурство', () => {
  it('смена от звонка до разбора: ошибка стоит времени, верный ход возвращает работу, а засчитывают её после двух верных ответов', async () => {
    const user = userEvent.setup()
    render(<OncallModule />)
    await user.click(button('Начать: Ошибки после выкатки'))
    const phone = screen.getByRole('region', { name: 'Телефон' })
    expect(phone).toHaveTextContent('00:03')
    expect(phone).toHaveTextContent('Доля ошибок 5xx в api выше 5 % уже три минуты.')
    await user.click(button('Взять трубку'))

    // Графики: сейчас плохо, а до звонка было спокойно. Минуту выбирают полосой, она слушается стрелок.
    expect(button(/^Доля ошибок api: 3\d\s%, выше 5\s%/)).toBeInTheDocument()
    const time = screen.getByRole('slider', { name: 'Минута на графиках' })
    fireEvent.change(time, { target: { value: '-5' } })
    expect(button(/^Доля ошибок api: 0\s%, граница 5\s%/)).toBeInTheDocument()
    expect(time).toHaveAttribute('aria-valuetext', 'вчера, 23:53, за 10\u00a0минут до звонка. За границей ничего нет')
    await user.click(button('Сейчас'))

    // Время правки ставит черту на графиках в ту же минуту.
    await user.click(button('вчера, 23:57, показать на графиках'))
    expect(time).toHaveValue('-1')

    // Журнал: своя служба и слово.
    const logs = screen.getByRole('region', { name: 'Журналы' })
    await user.type(within(logs).getByRole('searchbox'), 'undefinedcolumn')
    expect(within(logs).getAllByRole('listitem').every((line) => line.textContent!.includes('psycopg.errors.UndefinedColumn'))).toBe(true)
    await user.click(within(logs).getByRole('radio', { name: 'db' }))
    expect(within(logs).getByRole('list')).toHaveTextContent('Строк со словом «undefinedcolumn» к этой минуте нет.')

    // Неверное действие: часы и потери идут, рядом написано, почему не помогло. Второй раз его не сделать.
    await user.click(button(/^Перезапустить/))
    expect(screen.getByText('Образ тот же, и ошибка та же.', { selector: 'p *, p' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Оповещение' })).toHaveTextContent('00:05Потеряно заказов28ещё 4 в минуту')
    expect(screen.queryByRole('button', { name: /^Перезапустить/ })).toBeNull()

    await user.click(button(/^Откатить/))
    expect(screen.queryByRole('heading', { name: /Работа вернулась/ })).toBeNull()
    await user.click(button('Подождать минуту'))
    expect(screen.getByRole('heading', { name: 'Работа вернулась за 6\u00a0минут' })).toHaveFocus()
    expect(screen.getByRole('region', { name: 'Работа вернулась' })).toHaveTextContent('потеряно 44 заказа. То, что не помогло, заняло 2 минуты.')

    // Вопросы: неверный ответ объясняется и не мешает ответить ещё раз.
    await user.click(button(/^База упала/))
    expect(screen.getByText(/Каталог тоже ходит в базу/)).toBeInTheDocument()
    expect(screen.queryByText(/Что сделать, чтобы это не повторилось/)).toBeNull()
    await user.click(button(/^Код ждёт столбец/))
    expect(counted()).toBeUndefined()
    await user.click(button(/^Менять базу раньше кода/))
    expect(counted()).toBe(true)

    await user.click(button('Открыть разбор'))
    expect(screen.getByRole('region', { name: 'Разбор смены' })).toHaveTextContent('Новый код спросил столбец, которого в базе ещё не было.')
    const events = within(screen.getByRole('region', { name: 'Хронология' })).getAllByRole('listitem')
    expect(events.map((event) => event.textContent!.slice(0, 5))).toEqual(['23:57', '23:58', '00:03', '00:05', '00:08', '00:09'])
    expect(events[3]).toHaveTextContent('1Перезапустить apiНе помогло')
  })

  it('урок открывает нужную смену, начатую не сбрасывает; обновление страницы её помнит, сброс прогресса стирает', async () => {
    useApp.setState({ pendingDevWork: 'bad-release' })
    const { unmount } = render(<OncallModule />)
    expect(useApp.getState().pendingDevWork).toBeNull()
    fireEvent.click(button('Взять трубку'))
    fireEvent.click(button('Подождать пять'))
    const shift = useShift.getState().shift
    expect(shift).toMatchObject({ id: 'bad-release', now: 10 })

    act(() => useApp.getState().requestDevWork('bad-release'))
    expect(useShift.getState().shift).toBe(shift)

    // Обновление страницы: модуль загружается заново и читает память вкладки.
    unmount()
    vi.resetModules()
    const again = await import('./shift')
    expect(again.useShift.getState().shift).toEqual(shift)

    act(() => resetBenches())
    expect(useShift.getState().shift).toBeNull()
    expect(sessionStorage.getItem('bench:oncall')).toBeNull()
  })
})
