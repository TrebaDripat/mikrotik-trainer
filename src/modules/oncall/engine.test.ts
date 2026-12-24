import { describe, expect, it } from 'vitest'
import { INCIDENTS } from './catalog'
import { act, answer, begin, clockAt, dayAt, deedsOf, filterLogs, isBad, isSolved, logsAt, lostBy, pointsOf, read, summaryOf, timelineOf, viewOf, wait } from './engine'
import { SAMPLE } from './sample.test-helper'
import { axisOf, bare, dayWord, span, tick, tied, timeLabel, timeTicks, toCall } from './scale'
import type { Incident, Signal } from './types'

const [rps, errors, cpu, connections] = SAMPLE.signals as [Signal, Signal, Signal, Signal]
const start = { ...begin(SAMPLE), taken: true }
const signal = (over: Partial<Signal>): Signal => ({ id: 'errors', of: 'api', value: () => 0, ...over })

describe('часы', () => {
  it('считают от звонка и переходят через полночь во вчера', () => {
    expect(clockAt(SAMPLE, 5)).toBe('00:03')
    expect(clockAt(SAMPLE, 0)).toBe('23:58')
    expect([dayAt(SAMPLE, 5), dayAt(SAMPLE, 0)]).toEqual([0, -1])
    expect(dayWord(SAMPLE, 0)).toBe('вчера, ')
    expect([toCall(SAMPLE, 0), toCall(SAMPLE, 5), toCall(SAMPLE, 6)]).toEqual(['за 5\u00a0минут до звонка', 'в минуту звонка', 'через 1\u00a0минуту после звонка'])
    expect(span(125)).toBe('2\u00a0ч 5\u00a0мин')
  })

  it('под осью стоят круглые часы', () => {
    const ticks = timeTicks(SAMPLE, viewOf(SAMPLE, 5), 4)
    expect(ticks.length).toBeGreaterThan(1)
    expect(ticks.map((t) => Number(clockAt(SAMPLE, t).slice(3)) % 5)).toEqual(ticks.map(() => 0))
  })
})

describe('тексты', () => {
  it('число держится за единицу, а для слуха остаётся текст без разметки', () => {
    expect(tied('осталось 9 %, это 80 ГБ и 5 человек')).toBe('осталось 9\u00a0%, это 80\u00a0ГБ и 5 человек')
    expect(bare('Перезапусти `api`, забыли [[migration|миграцию]], смотри [[oom]]')).toBe('Перезапусти api, забыли миграцию, смотри OOM')
  })

  it('беда длиной в несколько дней подписана датами: одни и те же часы ничего бы не сказали', () => {
    const week: Incident = { ...SAMPLE, alertAt: 5760 }
    const view = viewOf(week, 5760)
    const labels = timeTicks(week, view, 4).map((t) => timeLabel(week, view, t))
    expect(labels.length).toBeGreaterThan(1)
    expect(new Set(labels).size).toBe(labels.length)
    expect(labels.every((label) => /^\d+\.03$/.test(label))).toBe(true)
  })
})

describe('сигналы', () => {
  it('дрожат одинаково при каждом взгляде и не сходят с ума', () => {
    const minutes = Array.from({ length: 200 }, (_, t) => read(SAMPLE, rps, {}, t))
    expect(Array.from({ length: 200 }, (_, t) => read(SAMPLE, rps, {}, t))).toEqual(minutes)
    expect(new Set(minutes).size).toBeGreaterThan(100)
    expect(Math.min(...minutes)).toBeGreaterThan(36)
    expect(Math.max(...minutes)).toBeLessThan(44)
  })

  it('ноль ошибок остаётся нулём, занятый целиком процессор - сотней, соединений больше предела не бывает', () => {
    expect(read(SAMPLE, errors, {}, -5)).toBe(0)
    expect(read(SAMPLE, cpu, { debug: 1 }, 3)).toBe(100)
    const minutes = Array.from({ length: 50 }, (_, index) => index)
    expect(new Set(minutes.map((t) => read(SAMPLE, connections, {}, t)))).toEqual(new Set([97]))
    const calm = minutes.map((t) => read(SAMPLE, connections, {}, t - 50))
    expect(calm.every((value) => Number.isInteger(value) && value <= 22 && value >= 20)).toBe(true)
  })

  it('действие не переписывает прошлое, даже если кривая сама о времени забыла', () => {
    const forgetful = signal({ value: (_, { done }) => (done.rollback === undefined ? 35 : 0) })
    const before = pointsOf(SAMPLE, forgetful, {}, 7)
    const after = pointsOf(SAMPLE, forgetful, { rollback: 8 }, 12)
    expect(after.slice(0, before.length)).toEqual(before)
    expect(after.at(-1)!.v).toBe(0)
  })

  it('граница бывает сверху и снизу', () => {
    expect([isBad(errors, 4.9), isBad(errors, 5)]).toEqual([false, true])
    const visitors = signal({ id: 'rps', limit: 10, value: (t) => (t < 0 ? 40 : 2) })
    expect([isBad(visitors, 40), isBad(visitors, 2)]).toEqual([false, true])
    expect(isBad(rps, 1000)).toBe(false)
  })

  it('на длинной беде точек меньше, чем минут, но короткий всплеск виден', () => {
    const long: Incident = { ...SAMPLE, alertAt: 600 }
    const spike = signal({ value: (t) => (t === 311 ? 50 : 0) })
    const points = pointsOf(long, spike, {}, 600)
    expect(points.length).toBeLessThan(300)
    expect(points.find((point) => point.t === 311)?.v).toBeGreaterThan(40)
    expect(points.at(-1)!.t).toBe(600)
  })

  it('ось начинается с нуля и вмещает и данные, и границу', () => {
    expect(axisOf(errors, [{ t: 0, v: 0.1 }])).toEqual([0, 5, 10])
    expect(axisOf(cpu, [{ t: 0, v: 25 }]).at(-1)).toBe(100)
    const slow = signal({ id: 'p95', limit: 1000 })
    const axis = axisOf(slow, [{ t: 0, v: 30_000 }])
    expect(axis[0]).toBe(0)
    expect(axis.at(-1)).toBeGreaterThanOrEqual(30_000)
    expect(axis.map((value) => tick('p95', value))[1]).toBe('10\u00a0с')
  })
})

describe('журналы', () => {
  it('повторяются, пока беда идёт, и замолкают после ремонта', () => {
    const errorsIn = (now: number, done = {}) => filterLogs(logsAt(SAMPLE, done, now), 'db', '').length
    expect(errorsIn(0)).toBe(1)
    expect(errorsIn(5)).toBe(6)
    expect(errorsIn(20, { rollback: 8 })).toBe(8)
  })

  it('строка с условием и без повтора появляется один раз, когда условие выполнилось', () => {
    const started = (now: number) => filterLogs(logsAt(SAMPLE, { rollback: 8 }, now), null, 'слушает')
    expect(started(7)).toEqual([])
    expect(started(30).map((entry) => entry.t)).toEqual([8])
  })

  it('внутри минуты причина стоит раньше следствия, поиск не смотрит на большие буквы', () => {
    const all = logsAt(SAMPLE, {}, 5)
    expect(all.map((entry) => entry.service)).toEqual(Array.from({ length: 6 }, () => ['db', 'api']).flat())
    expect(all[0]!.second).toBe(all[1]!.second)
    expect(filterLogs(all, null, ' undefinedCOLUMN ').every((entry) => entry.service === 'api')).toBe(true)
    expect(filterLogs(all, 'db', 'undefinedcolumn')).toEqual([])
  })

  it('частые повторы внутри минуты стоят в разные секунды, старые за левым краем графиков не копятся', () => {
    const chatty: Incident = { ...SAMPLE, logs: [{ service: 'web', level: 'info', text: 'GET /', from: -5000, every: 0.25 }] }
    const entries = logsAt(chatty, {}, 5)
    expect(entries).toHaveLength(4 * 25 + 4)
    expect(entries[0]!.t).toBe(viewOf(chatty, 5).from)
    expect(new Set(entries.filter((entry) => entry.t === 0).map((entry) => entry.second)).size).toBe(4)
  })
})

describe('смена', () => {
  it('неверное действие тратит время и заказы, верное возвращает работу и останавливает часы', () => {
    const wrong = act(SAMPLE, start, 'restart')
    expect(wrong).toMatchObject({ now: 7, done: { restart: 7 }, back: null })
    expect(lostBy(SAMPLE, wrong.done, wrong.now)).toBe(28)

    const fixed = act(SAMPLE, wrong, 'rollback')
    expect(fixed).toMatchObject({ now: 10, back: null })
    const over = wait(SAMPLE, fixed, 1)
    expect(over.back).toBe(11)
    expect(over.now).toBeGreaterThan(over.back!)
    expect(wait(SAMPLE, over, 5)).toBe(over)
    expect(act(SAMPLE, over, 'debug')).toBe(over)
    expect(summaryOf(SAMPLE, over)).toEqual({ minutes: 6, trouble: 11, lost: 44, wasted: 2 })
  })

  it('подождать пять минут - всё равно узнать точную минуту, когда работа вернулась', () => {
    expect(wait(SAMPLE, act(SAMPLE, start, 'rollback'), 5)).toMatchObject({ back: 9, now: 14 })
  })

  it('одно и то же дважды не делается, номера идут по порядку дел, а не по списку', () => {
    const shift = act(SAMPLE, act(SAMPLE, act(SAMPLE, start, 'debug'), 'restart'), 'debug')
    expect(shift.now).toBe(8)
    expect(deedsOf(SAMPLE, shift.done).map(({ number, action }) => [number, action.id])).toEqual([
      [1, 'debug'],
      [2, 'restart'],
    ])
  })

  it('засчитана, когда работа вернулась и оба ответа верны; ошибиться можно', () => {
    const over = wait(SAMPLE, act(SAMPLE, start, 'rollback'), 1)
    const tried = answer(answer(over, 'cause', 0), 'cause', 1)
    expect(isSolved(SAMPLE, tried)).toBe(false)
    expect(isSolved(SAMPLE, answer(tried, 'prevent', 0))).toBe(true)
    expect(isSolved(SAMPLE, answer(answer(start, 'cause', 1), 'prevent', 0))).toBe(false)
  })

  it('хронология собирает всё по минутам: что меняли, начало, звонок, дела и конец', () => {
    const over = wait(SAMPLE, act(SAMPLE, act(SAMPLE, start, 'restart'), 'rollback'), 1)
    expect(timelineOf(SAMPLE, over).map(({ kind, t }) => [kind, t])).toEqual([
      ['change', -1],
      ['start', 0],
      ['alert', 5],
      ['deed', 7],
      ['deed', 10],
      ['back', 11],
    ])
  })

  it('смена переживает JSON', () => {
    const shift = act(SAMPLE, start, 'restart')
    expect(JSON.parse(JSON.stringify(shift))).toEqual(shift)
  })
})

describe('написанные происшествия', () => {
  it('каждое доводится до конца лечащими действиями, а графики помещаются на свои оси', () => {
    const problems = Object.values(INCIDENTS).flatMap((incident) => {
      let shift = { ...begin(incident), taken: true }
      for (const { id, effect } of incident.actions) if (effect === 'fix') shift = act(incident, shift, id)
      for (let count = 0; count < 200 && shift.back === null; count++) shift = wait(incident, shift, 5)
      const drawn = incident.signals.map((item) => ({ item, points: pointsOf(incident, item, shift.done, shift.now) }))
      const torn = drawn.filter(({ item, points }) => points.some(({ v }) => !Number.isFinite(v) || v < 0 || v > axisOf(item, points).at(-1)!))
      return [...(shift.back === null ? [`${incident.id}: работа не вернулась`] : []), ...torn.map(({ item }) => `${incident.id}: ${item.id} ${item.of} не на оси`)]
    })
    expect(problems).toEqual([])
  })
})
