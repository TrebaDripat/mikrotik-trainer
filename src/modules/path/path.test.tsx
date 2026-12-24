import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Suspense } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { COURSES, LEVELS } from '@/shared/lessons'
import { useApp } from '@/store'
import PathModule from '.'
import { EXAM_LENGTH, pickExam } from './exam'
import { loadAllLessons } from './lessons'
import { lesson as sample } from './lessons/mac-switch'

const app = () => useApp.getState()
const open = async (hash: string) => {
  await act(async () => {
    location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
  await act(async () => {
    render(
      <Suspense fallback="ждём">
        <PathModule />
      </Suspense>,
    )
  })
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  useApp.setState(useApp.getInitialState(), true)
})

describe('шкаф со ступенями', () => {
  it('новичку предлагает первый урок и открывает первую ступень', async () => {
    await open('#/path')
    expect(screen.getByRole('link', { name: /Начать с первого урока/ })).toHaveAttribute('href', `#/path/${COURSES.net.lessons[0]!.id}`)
    expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /^Ступень/ })).toHaveLength(LEVELS.length)
  })

  it('дальше ведёт по порядку, а урок, куда только заглянули, даёт отдельной ссылкой', async () => {
    useApp.setState({ lastLesson: { net: 'mask' }, lessonsDone: { network: true } })
    await open('#/path')
    expect(screen.getByRole('link', { name: /Продолжить/ })).toHaveAttribute('href', '#/path/devices')
    expect(screen.getByRole('link', { name: '«Маска подсети»' })).toHaveAttribute('href', '#/path/mask')
    act(() => app().passLesson('mask'))
    expect(screen.queryByRole('link', { name: '«Маска подсети»' })).toBeNull()
  })
})

describe('урок', () => {
  it('пройден, когда на все вопросы ответили верно; ошибка объясняется и не мешает ответить ещё раз', async () => {
    const user = userEvent.setup()
    await open('#/path/mac-switch')
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('MAC-адрес и память свитча')
    expect(app().lastLesson.net).toBe('mac-switch')
    const [first] = sample.quiz
    const wrong = first!.options.findIndex((_, index) => index !== first!.right)
    const button = (text: string) => screen.getByRole('button', { name: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })
    await user.click(button(first!.options[wrong]!.text))
    expect(screen.getByText(first!.options[wrong]!.why, { exact: false })).toBeInTheDocument()
    expect(app().lessonsDone['mac-switch']).toBeUndefined()
    for (const { options, right } of sample.quiz) await user.click(button(options[right]!.text))
    expect(app().lessonsDone['mac-switch']).toBe(true)
    expect(screen.getByText('Урок пройден')).toBeInTheDocument()
  })

  it('практика ведёт сразу к делу: заявка ждёт в тренажёре', async () => {
    const user = userEvent.setup()
    await open('#/path/mac-switch')
    const practice = await screen.findByRole('region', { name: 'Теперь руками' })
    await user.click(within(practice).getByRole('button', { name: 'Взять заявку' }))
    expect(app().pendingWork).toEqual({ ticket: 'dead-port' })
    expect(app().returnTo).toBe('mac-switch')
    expect(location.hash).toBe('#/winbox')
  })
})

describe('общая проверка', () => {
  it('берёт разные вопросы, сначала по одному из урока, и при том же зерне те же самые', async () => {
    const lessons = await loadAllLessons()
    const exam = pickExam(lessons, 7)
    expect(exam).toHaveLength(Math.min(EXAM_LENGTH, lessons.flatMap((lesson) => lesson.quiz).length))
    expect(new Set(exam.map((item) => item.question.ask)).size).toBe(exam.length)
    expect(new Set(exam.slice(0, lessons.length).map((item) => item.lesson)).size).toBe(Math.min(exam.length, lessons.length))
    expect(pickExam(lessons, 7)).toEqual(exam)
  })
})
