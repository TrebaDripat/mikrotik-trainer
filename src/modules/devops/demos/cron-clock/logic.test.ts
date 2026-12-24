import { describe, expect, it } from 'vitest'
import { nextRuns, parse, remark, stamp, words, type Schedule } from './logic'

/** Часы учебного сервера: вторник, 16 марта 2027, 10:15 UTC. */
const NOW = Date.UTC(2027, 2, 16, 10, 15)
const at = (line: string): Schedule => {
  const parsed = parse(line.split(' '))
  if (!parsed.ok) throw new Error(`${line}: ${parsed.field.bad}`)
  return parsed.schedule
}
const next = (line: string, count = 3) => nextRuns(at(line), NOW, count).map((run) => Object.values(stamp(run, NOW)).join(' '))
const bad = (line: string) => {
  const parsed = parse(line.split(' '))
  return parsed.ok ? null : parsed.field.bad
}

describe('расписание cron', () => {
  it('считает ближайшие запуски от часов сервера', () => {
    expect(next('0 3 * * *')).toEqual(['ср, 17 марта 03:00', 'чт, 18 марта 03:00', 'пт, 19 марта 03:00'])
    expect(next('*/15 9-17 * * 1-5', 2)).toEqual(['вт, 16 марта 10:30', 'вт, 16 марта 10:45'])
    expect(next('0 0 1 * *', 2)).toEqual(['чт, 1 апреля 00:00', 'сб, 1 мая 00:00'])
    expect(next('0 0 29 2 *', 1)).toEqual(['вт, 29 февраля 2028 00:00'])
  })

  it('день месяца и день недели вместе значат «или», а со звёздочкой «и»', () => {
    expect(next('0 0 13 * 5', 4)).toEqual(['пт, 19 марта 00:00', 'пт, 26 марта 00:00', 'пт, 2 апреля 00:00', 'пт, 9 апреля 00:00'])
    expect(nextRuns(at('0 0 13 * 5'), NOW, 5).map((run) => new Date(run).getUTCDate())).toContain(13)
    expect(next('0 0 * * 5', 1)).toEqual(['пт, 19 марта 00:00'])
  })

  it('говорит словами', () => {
    const said = (line: string) => words(at(line))
    expect(said('0 3 * * *')).toBe('Каждый день в 03:00')
    expect(said('* 3 * * *')).toBe('Каждый день каждую минуту с 03:00 до 03:59')
    expect(said('*/5 * * * *')).toBe('Каждые 5 минут')
    expect(said('* * * * *')).toBe('Каждую минуту')
    expect(said('*/15 9-17 * * 1-5')).toBe('По будням каждые 15 минут с 09:00 до 17:45')
    expect(said('30 */6 * * *')).toBe('Каждый день в 00:30, 06:30, 12:30 и 18:30')
    expect(said('15 * * * *')).toBe('На 15-й минуте каждого часа')
    expect(said('0 9 1,15 * *')).toBe('1-го и 15-го числа каждого месяца в 09:00')
    expect(said('0 0 13 * 5')).toBe('13-го числа и ещё по пятницам в 00:00')
    expect(said('0 9 * 12 0')).toBe('По воскресеньям в 09:00, только в декабре')
    expect(said('0 9 1 1 *')).toBe('1-го числа января в 09:00')
    expect(said('*/7 * * * *')).toBe('На минутах 0, 7, 14 … 56 каждого часа')
  })

  it('отказывается от того же, от чего отказывается crontab', () => {
    expect([bad('60 3 * * *'), bad('0 24 * * *'), bad('0 0 0 * *'), bad('0 0 * 13 *'), bad('0 0 * * 8')]).toEqual(['bad minute', 'bad hour', 'bad day-of-month', 'bad month', 'bad day-of-week'])
    expect(at('0 9 * * mon-fri').weekday.values).toEqual([1, 2, 3, 4, 5])
    expect(at('0 9 * * 7').weekday.values).toEqual([0])
  })

  it('о спорных записях говорит, как надо, и ответ crontab не выдумывает', () => {
    const said = (line: string) => {
      const parsed = parse(line.split(' '))
      return parsed.ok ? '' : parsed.said
    }
    expect(said('60 3 * * *')).toContain('ответит `bad minute`')
    expect(said('5/15 * * * *')).toContain('`5-59/15`')
    expect(said('0 22-6 * * *')).toContain('`22-23,0-6`')
    expect(said(' 3 * * *')).toContain('сдвинутся')
    expect(said('*/0 * * * *')).toContain('Нулевого шага')
    for (const line of ['5/15 * * * *', '0 22-6 * * *', ' 3 * * *', '*/0 * * * *']) expect(said(line)).not.toContain('bad')
    // Советы и сами обязаны читаться.
    expect([said('5-59/15 * * * *'), said('0 22-23,0-6 * * *')]).toEqual(['', ''])
  })

  it('предупреждает о ловушках', () => {
    const say = (line: string) => remark(at(line), nextRuns(at(line), NOW, 5).length)
    expect(say('* 3 * * *')).toContain('60 запусков')
    expect(say('0 0 13 * 5')).toContain('любого из двух')
    expect(say('0 0 30 2 *')).toContain('никогда')
    expect(say('*/7 * * * *')).toContain('пауза будет 4 минуты, а не 7')
    expect(say('*/40 * * * *')).toContain('пауза будет 20 минут, а не 40')
    expect(say('*/7 3 * * *')).not.toContain('пауза')
    expect(say('0 0 31 * *')).toContain('не в каждом месяце')
    expect(say('0 0 31 12 *')).not.toContain('не в каждом месяце')
  })
})
