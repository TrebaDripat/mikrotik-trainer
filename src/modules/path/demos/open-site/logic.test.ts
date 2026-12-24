import { describe, expect, it } from 'vitest'
import { isLessonId } from '@/shared/lessons'
import { stateOf, STEPS } from './logic'

describe('лента открытия сайта', () => {
  it('порядок: имя раньше соединения, соединение раньше шифра, шифр раньше запроса', () => {
    expect(STEPS.map((step) => step.name)).toEqual(['Адрес', 'Имя', 'Шлюз', 'Маршрут', 'NAT', 'TCP', 'TLS', 'Запрос', 'Ответ'])
  })
  it('каждый шаг ведёт в настоящий урок', () => {
    expect(STEPS.filter((step) => !isLessonId(step.lesson))).toEqual([])
  })
  it('после поломки остальные шаги не случаются', () => {
    expect(STEPS.map((_, index) => stateOf(index, 1, true))).toEqual(['done', 'broken', ...Array(7).fill('unreached')])
  })
  it('без поломки дорога просто ещё впереди', () => {
    expect([0, 1, 2].map((index) => stateOf(index, 1, false))).toEqual(['done', 'here', 'ahead'])
  })
})
