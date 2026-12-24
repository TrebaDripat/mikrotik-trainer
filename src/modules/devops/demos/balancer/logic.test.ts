import { describe, expect, it } from 'vitest'
import { CHECK_EVERY, CUSTOMERS, errorsIn, loadOf, serve, SERVERS, told } from './logic'

const run = (sick: number[], check: boolean) => serve({ sick: SERVERS.map((_, index) => sick.includes(index)), check })
const loads = (served: ReturnType<typeof serve>) => SERVERS.map((_, index) => loadOf(served, index))

describe('балансировщик', () => {
  it('здоровым раздаёт поровну, и ошибок нет', () => {
    for (const check of [false, true]) {
      expect(loads(run([], check))).toEqual([6, 6, 6])
      expect(errorsIn(run([], check))).toBe(0)
    }
  })

  it('без проверки больной получает свою треть до самого конца', () => {
    const served = run([1], false)
    expect(errorsIn(served)).toBe(CUSTOMERS / 3)
    expect(served.at(-2)).toEqual({ server: 1, ok: false })
  })

  it('проверка спасает не с первой секунды, а с первой проверки', () => {
    for (const sick of [0, 1, 2]) {
      const served = run([sick], true)
      expect(errorsIn(served.slice(0, CHECK_EVERY)), SERVERS[sick]!.name).toBeGreaterThan(0)
      expect(errorsIn(served.slice(CHECK_EVERY)), SERVERS[sick]!.name).toBe(0)
    }
  })

  it('остальным достаётся больше, а когда больны все, отдавать некому', () => {
    expect(Math.max(...loads(run([1], true)))).toBeGreaterThan(6)
    const nobody = run([0, 1, 2], true)
    expect(errorsIn(nobody)).toBe(CUSTOMERS)
    expect(nobody.at(-1)).toEqual({ server: null, ok: false })
  })

  it('слова называют те же числа, что на картинке', () => {
    expect(told({ sick: [false, true, false], check: false })).toContain('Ошибок 6 из 18')
    expect(told({ sick: [false, true, false], check: true })).toContain('Ошибок всего 2')
  })
})
