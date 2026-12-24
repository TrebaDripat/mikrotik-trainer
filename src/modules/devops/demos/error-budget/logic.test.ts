import { describe, expect, it } from 'vitest'
import { budgetOf, costOf, decide, GOALS, spentOf, timeText, told, TROUBLES } from './logic'

describe('бюджет ошибок', () => {
  it('минуты за 30 дней те же, что в таблице урока', () => {
    expect(GOALS.map(({ id }) => timeText(budgetOf(id)))).toEqual(['7 ч 12 мин', '3 ч 36 мин', '43 мин 12 с', '21 мин 36 с', '4 мин 19 с'])
  })

  it('частичная беда стоит меньше полной той же длины', () => {
    expect(TROUBLES.map(costOf)).toEqual([1, 12, 6, 35])
  })

  it('одни и те же беды при разных целях ведут к разным решениям', () => {
    const spent = spentOf(['release', 'db'])
    expect(GOALS.map(({ id }) => decide(budgetOf(id), spent))).toEqual(['go', 'go', 'go', 'go', 'stop'])
    expect(decide(budgetOf('99.9'), spentOf(['db', 'cert']))).toBe('stop')
    expect(decide(budgetOf('99.9'), spentOf(['cert']))).toBe('careful')
  })

  it('когда бюджет кончился, называет, что чинить первым', () => {
    expect(told('99.9', ['db', 'cert'])).toContain('продление сертификата')
    expect(told('99.95', ['release', 'cert'])).toContain('Перерасход 14 мин 24 с')
    expect(told('99.99', ['release', 'db'])).toContain('базу')
  })
})
