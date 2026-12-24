import { describe, expect, it } from 'vitest'
import { parseCidr, parseIp, sameSubnet, subnetOf } from '@/shared/net/ip'
import { makeTask, places, type Level, type Task } from './tasks'

const levels: Level[] = ['easy', 'hard']
const tasks = (level: Level): Task[] => Array.from({ length: 240 }, (_, n) => makeTask(5, n, level))
const of = (kind: Task['kind']) => levels.flatMap((level) => tasks(level).filter((task) => task.kind === kind))

describe('задачи на подсети', () => {
  it.each(levels)('%s: варианты разные, верный среди них, решение написано', (level) => {
    for (const task of tasks(level)) {
      expect(new Set(task.options).size, task.ask).toBe(task.options.length)
      expect(task.options.length, task.ask).toBeGreaterThanOrEqual(task.kind === 'neighbours' ? 2 : 3)
      expect(task.options[task.right], task.ask).toBeDefined()
      expect(task.solution.join(' ')).not.toMatch(/NaN|undefined|-\d/)
    }
  })

  it('ответ о сети сходится с арифметикой', () => {
    for (const { ask, options, right } of of('network')) {
      const own = parseCidr(ask.match(/[\d.]+\/\d+/)![0])!
      expect(parseCidr(options[right]!)!.ip).toBe(subnetOf(own.ip, own.prefix).network)
    }
  })

  it('соседи определяются по маске', () => {
    for (const { ask, right } of of('neighbours')) {
      const [a, b] = ask.match(/\d+(?:\.\d+){3}/g)!.map((text) => parseIp(text)!)
      const prefix = Number(ask.match(/\/(\d+)/)![1])
      expect(a).not.toBe(b)
      expect(right).toBe(sameSubnet(a!, b!, prefix) ? 0 : 1)
    }
  })

  it('соседи с /24: решение сравнивает адреса целиком, а не последнее число', () => {
    const whole = Array.from({ length: 1200 }, (_, n) => makeTask(5, n, 'hard')).filter((task) => task.kind === 'neighbours' && task.ask.includes('маска /24'))
    expect(new Set(whole.map((task) => task.right)).size).toBe(2)
    for (const { ask, solution, ruler } of whole) {
      const other = ask.match(/\d+(?:\.\d+){3}/g)![1]!
      expect(solution.at(-1)).toContain(other)
      expect(ruler).toBeNull()
    }
  })

  it('подобранная маска вмещает всех, а следующая уже нет', () => {
    for (const { ask, options, right } of of('fit')) {
      const need = Number(ask.match(/на (\d+)/)![1]) + 1
      const prefix = Number(options[right]!.slice(1))
      expect(2 ** (32 - prefix) - 2).toBeGreaterThanOrEqual(need)
      expect(2 ** (31 - prefix) - 2).toBeLessThan(need)
    }
  })

  it('склоняет места', () => {
    expect([1, 2, 5, 11, 14, 62, 254].map(places)).toEqual(['1 место', '2 места', '5 мест', '11 мест', '14 мест', '62 места', '254 места'])
  })
})
