import { describe, expect, it } from 'vitest'
import { termById } from '@/shared/glossary'
import { worksIn } from '@/shared/devops/works'
import { isLessonId, lessonInfo } from '@/shared/lessons'
import { dayWave, follow, pile, saw, wrap } from '../curves'
import { act, begin, clockAt, isBad, logsAt, wait, worldAt, type Shift } from '../engine'
import type { Action, Incident, Signal, SignalId } from '../types'

const files = import.meta.glob<{ incident: Incident }>(['./*.ts', '!./*.test.ts'], { eager: true })
const incidents = Object.entries(files).map(([path, { incident }]) => [path.slice(2, -3), incident] as const)

/** За восемь часов после звонка любая из этих бед успевает показать себя целиком, а пила памяти дважды сорваться. */
const HORIZON = 480
const range = (from: number, to: number, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => from + index * step)

const start = (incident: Incident): Shift => ({ ...begin(incident), taken: true })
/** Дела подряд, как их сделал бы дежурный. */
const after = (incident: Incident, ...ids: string[]) => ids.reduce((shift, id) => act(incident, shift, id), start(incident))
const ids = (incident: Incident, ...effects: Action['effect'][]) => incident.actions.filter(({ effect }) => effects.includes(effect)).map(({ id }) => id)
const value = (signal: Signal, { done }: Shift, t: number) => signal.value(t, worldAt(done, t))

/** Заметно хуже: запросов меньше, всего остального больше. Мелкая разница не считается. */
const NOTICEABLE: Record<SignalId, number> = { rps: 0, errors: 1, p50: 50, p95: 100, cpu: 5, memory: 3, disk: 2, connections: 5, queue: 10 }
const worse = (id: SignalId, now: number, before: number) => (id === 'rps' ? now < before * 0.75 : now > before * 1.02 + NOTICEABLE[id])
/** Минуты и сигналы, где с действием стало хуже (или лучше, если поменять местами), чем без него. */
function compare(incident: Incident, one: Shift, two: Shift, minutes: number[]) {
  return minutes.flatMap((t) => incident.signals.filter((signal) => worse(signal.id, value(signal, one, t), value(signal, two, t))).map(({ id }) => `${id} в минуту ${t}`))
}
const lostIn = (incident: Incident, { done }: Shift, minutes: number[]) => minutes.reduce((sum, t) => sum + incident.lost(t, worldAt(done, t)), 0)

it('написаны все происшествия раздела', () => {
  expect(incidents.map(([id]) => id).sort()).toEqual(worksIn('oncall').map(({ id }) => id).sort())
})

it('верный вариант не стоит на одном и том же месте', () => {
  for (const question of ['cause', 'prevent'] as const) {
    const places = incidents.map(([, incident]) => incident[question].right)
    for (const place of [0, 1, 2, 3]) expect(places.filter((right) => right === place).length, `${question}: место ${place}`).toBeGreaterThanOrEqual(2)
  }
})

describe.each(incidents)('%s', (id, incident) => {
  const { signals, logs, changes, actions, alertAt } = incident
  const calm = start(incident)
  const ahead = range(alertAt, alertAt + HORIZON)

  it('лежит в своём файле, всего в нём вдоволь и ничего не повторяется', () => {
    expect(incident.id).toBe(id)
    expect(incident.clock).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/)
    for (const [items, least, most] of [
      [signals.map((signal) => signal.id), 5, 7],
      [logs.map((line) => `${line.from} ${line.every} ${line.service} ${line.text}`), 6, 12],
      [changes.map((change) => change.text), 3, 5],
      [actions.map((action) => action.id), 5, 7],
    ] as const) {
      expect(items.length).toBeGreaterThanOrEqual(least)
      expect(items.length).toBeLessThanOrEqual(most)
      expect(new Set(items).size, items.join('\n')).toBe(items.length)
    }
    for (const effect of ['fix', 'relief', 'nothing', 'harm'] as const) expect(ids(incident, effect).length, effect).toBeGreaterThan(0)
    // Виновата не больше чем одна правка: в минуту, когда всё началось, стоит только она.
    expect(changes.filter(({ before }) => before === 0).length).toBeLessThanOrEqual(1)
    expect(changes.every(({ before }) => before >= 0 && before <= 1440)).toBe(true)
  })

  it('до беды всё спокойно, а к звонку её видно по приборам', () => {
    for (const t of range(-20, -1)) {
      expect(signals.filter((signal) => isBad(signal, value(signal, calm, t))).map((signal) => signal.id)).toEqual([])
      expect(incident.lost(t, worldAt({}, t))).toBe(0)
    }
    expect(signals.some((signal) => isBad(signal, value(signal, calm, alertAt)))).toBe(true)
  })

  it('сама беда не проходит', () => {
    expect(wait(incident, calm, HORIZON).back).toBeNull()
  })

  it.each(ids(incident, 'fix'))('верное действие %s возвращает работу надолго', (fix) => {
    const { back, done } = wait(incident, after(incident, fix), 90)
    expect(back).not.toBeNull()
    const later = range(back!, back! + HORIZON)
    expect(later.filter((t) => !incident.recovered(t, worldAt(done, t)))).toEqual([])
    expect(later.filter((t) => incident.lost(t, worldAt(done, t)) > 0)).toEqual([])
    // Ложная тревога - исключение: процессор и дальше занят по ночам, просто звонить об этом больше некому.
    const watched = signals.filter((signal) => id !== 'false-alarm' || signal.id !== 'cpu')
    expect(later.flatMap((t) => watched.filter((signal) => isBad(signal, value(signal, { ...calm, done }, t))).map((signal) => `${signal.id} в минуту ${t}`))).toEqual([])
  })

  it.each(ids(incident, 'relief'))('передышка %s помогает, но работу не возвращает', (relief) => {
    const shift = after(incident, relief)
    expect(wait(incident, shift, HORIZON).back).toBeNull()
    const minutes = ahead.filter((t) => t >= shift.done[relief]!)
    // Там, где людям и так не больно, выигрывать, кроме тишины, нечего.
    if (id === 'false-alarm') return
    const easier = compare(incident, calm, shift, minutes).length > 0 || lostIn(incident, shift, minutes) < 0.9 * lostIn(incident, calm, minutes)
    expect(easier).toBe(true)
  })

  it.each(ids(incident, 'nothing'))('бесполезное действие %s ничего не улучшает', (nothing) => {
    const shift = after(incident, nothing)
    expect(wait(incident, shift, HORIZON).back).toBeNull()
    const minutes = ahead.filter((t) => t >= shift.done[nothing]! + 10)
    expect(compare(incident, calm, shift, minutes)).toEqual([])
    expect(lostIn(incident, shift, minutes)).toBeGreaterThanOrEqual(0.99 * lostIn(incident, calm, minutes))
  })

  it.each(ids(incident, 'harm'))('вредное действие %s делает хуже', (harm) => {
    const shift = after(incident, harm)
    expect(wait(incident, shift, HORIZON).back).toBeNull()
    expect(compare(incident, shift, calm, ahead).length).toBeGreaterThan(0)
  })

  it('тупиков нет: что ни сделай сначала, верное действие потом всё равно возвращает работу', () => {
    const others = ids(incident, 'relief', 'nothing', 'harm')
    for (const fix of ids(incident, 'fix')) {
      for (const first of [...others.map((other) => [other]), others, [...others].reverse()]) {
        expect(wait(incident, after(incident, ...first, fix), 240).back, `${first.join(', ')}, потом ${fix}`).not.toBeNull()
      }
    }
  })

  it('промедлить можно: и через пять часов верное действие возвращает работу', () => {
    for (const fix of ids(incident, 'fix')) expect(wait(incident, act(incident, wait(incident, calm, 300), fix), 240).back, fix).not.toBeNull()
  })

  it('при любых действиях показания остаются разумными, а прошлое не меняется', () => {
    const names = actions.map((action) => action.id)
    const orders = [[], ...names.map((name) => [name]), ...names.flatMap((one) => names.filter((two) => two !== one).map((two) => [one, two])), names, [...names].reverse()]
    const wrong = new Set<string>()
    for (const order of orders) {
      // Дела подряд без движка: он остановил бы часы после верного действия, а проверить надо и то, что после.
      const done: Record<string, number> = {}
      order.reduce((t, name) => (done[name] = t + actions.find((action) => action.id === name)!.minutes), alertAt)
      const first = Math.min(...Object.values(done))
      for (const t of range(-24, alertAt + HORIZON, 4)) {
        const seen: Partial<Record<SignalId, number>> = {}
        for (const signal of signals) {
          const now = (seen[signal.id] = signal.value(t, { done }))
          const most = ['errors', 'cpu', 'memory', 'disk'].includes(signal.id) ? 100 : signal.id === 'connections' ? ('raise' in done ? 200 : 100) : 130_000
          if (!(now >= 0 && now <= most + 1e-9)) wrong.add(`${order.join(', ')}: ${signal.id} = ${now}`)
          if (t < first && now !== signal.value(t, { done: {} })) wrong.add(`${order.join(', ')}: прошлое ${signal.id} переписано`)
        }
        if ((seen.p50 ?? 0) > (seen.p95 ?? Infinity)) wrong.add(`${order.join(', ')}: p50 больше p95`)
        const lost = incident.lost(t, { done })
        if (!(lost >= 0 && lost <= 72)) wrong.add(`${order.join(', ')}: потеряно ${lost}`)
      }
    }
    expect([...wrong]).toEqual([])
  })

  it('упали запросы - упала и работа у api', () => {
    const rps = signals.find((signal) => signal.id === 'rps')!
    const cpu = signals.find((signal) => signal.id === 'cpu' && signal.of === 'api')
    if (!cpu) return
    for (const t of ahead) {
      const share = value(rps, calm, t) / value(rps, calm, -1)
      if (share < 0.5) expect(value(cpu, calm, t)).toBeLessThan(value(cpu, calm, -1))
      if (share > 2) expect(value(cpu, calm, t)).toBeGreaterThan(value(cpu, calm, -1))
    }
  })

  it('журнал: есть безобидный шум, есть улика, после ремонта улики кончаются', () => {
    // Время ставит экран. Дата внутри строки спорила бы с ним при каждом повторе.
    expect(logs.filter(({ text }) => /\d{4}[-/]\d{2}[-/]\d{2}|\d{2}:\d{2}:\d{2}/.test(text)).map(({ text }) => text)).toEqual([])
    expect(new Set(logs.map((line) => line.service)).size).toBeGreaterThanOrEqual(3)
    const seen = logsAt(incident, {}, alertAt)
    const quiet = new Set(seen.filter((entry) => entry.t < 0).map((entry) => entry.text))
    expect(quiet.size, 'шум до беды').toBeGreaterThanOrEqual(2)
    expect(seen.some((entry) => entry.t >= 0 && !quiet.has(entry.text)), 'улика к минуте звонка').toBe(true)
    for (const fix of ids(incident, 'fix')) {
      const { back, done } = wait(incident, after(incident, fix), 90)
      const late = logsAt(incident, done, back! + 60).filter((entry) => entry.t > back! + 2 && entry.level === 'error' && !logs.some((line) => line.text === entry.text && line.from < 0))
      expect(late.map((entry) => `${entry.t} ${entry.text}`), fix).toEqual([])
    }
  })

  it('на вопросы есть верный ответ, и он не выдаёт себя длиной', () => {
    for (const { ask, options, right } of [incident.cause, incident.prevent]) {
      expect(options, ask).toHaveLength(4)
      expect(options[right], ask).toBeDefined()
      expect(new Set(options.map((option) => option.text)).size, ask).toBe(4)
      const others = options.filter((_, index) => index !== right).map((option) => option.text.length)
      expect(options[right]!.text.length, ask).toBeLessThanOrEqual(1.7 * Math.max(...others))
    }
  })

  it('урок существует, разбор не пустой', () => {
    expect(isLessonId(incident.debrief.lesson)).toBe(true)
    expect(lessonInfo(incident.debrief.lesson).track).toBe('devops')
    expect(incident.debrief.path.length).toBeGreaterThanOrEqual(3)
  })

  it('тексты набраны по правилам', () => {
    const all = texts(incident)
    const prose = all.map(([path, text]) => [path, text.replace(/`[^`]*`/g, '`…`')] as const)
    const bad = (rule: RegExp, among: readonly (readonly [string, string])[] = prose) => among.filter(([, text]) => rule.test(text)).map(([path, text]) => `${path}: ${text}`)
    expect(all.filter(([, text]) => text.trim() === '')).toEqual([])
    expect(bad(/ - /), 'дефис вместо тире').toEqual([])
    expect(bad(/"/), 'прямые кавычки').toEqual([])
    expect(bad(/!/), 'восклицательный знак').toEqual([])
    expect(bad(/ {2,}/, all), 'двойной пробел').toEqual([])
    expect(bad(/\p{Extended_Pictographic}/u, all), 'эмодзи').toEqual([])
    expect(bad(/не просто|важно понимать|давай(те)? разбер/i), 'канцелярит').toEqual([])
    expect(all.filter(([, text]) => (text.split('`').length - 1) % 2 === 1).map(([path]) => path), 'непарная обратная кавычка').toEqual([])
    expect(all.flatMap(([, text]) => [...text.matchAll(/\[\[([^\]|]+)/g)].map((match) => match[1]!)).filter((term) => !termById(term)), 'нет в словаре').toEqual([])
    // Фраза без точки в конце - обрывок. У названий правок, действий и вариантов точки нет.
    expect(all.filter(([path, text]) => !/\.(text|label|clock)$/.test(path) && !/[.?»]$/.test(text)).map(([path, text]) => `${path}: ${text}`), 'нет точки в конце').toEqual([])
  })
})

/** Все слова происшествия вместе с местом. Строки журналов печатаются как есть, к ним правила русского набора не относятся. */
function texts(source: unknown, path = ''): [string, string][] {
  if (typeof source === 'string') return [[path, source]]
  if (source === null || typeof source !== 'object') return []
  return Object.entries(source).flatMap(([key, item]) => (['id', 'of', 'logs', 'effect', 'lesson'].includes(key) ? [] : texts(item, `${path}.${key}`)))
}

describe('общие кривые', () => {
  it('волна дня: людно в четыре дня, тихо в четыре ночи, а часы идут от названной минуты', () => {
    const day = dayWave('16:00', 100)
    expect([day(100), day(100 + 720), day(100 + 1440)].map((share) => Number(share.toFixed(6)))).toEqual([1, 0.2, 1])
  })

  it('возврат после действия начинается там, где застал, и останавливается у цели', () => {
    const world = { done: { fix: 5 } }
    const level = (t: number) => follow(t, world, (at) => (at >= 5 ? 0 : 1), { up: 1, down: 1 })
    expect(level(-3)).toBe(0)
    expect(level(5.001)).toBeCloseTo(level(4.999), 2)
    expect(level(5)).toBeGreaterThan(0.99)
    expect(level(12)).toBeLessThan(0.01)
  })

  it('накопленное тает не ниже дна, а цель без действий меняется в названную минуту', () => {
    const world = { done: { fix: 10 } }
    expect(pile(10, world, () => 12)).toBe(120)
    expect(pile(13, world, (at) => (at >= 10 ? -48 : 12), { low: 3 })).toBe(3)
    expect(pile(4, { done: {} }, (at) => (at >= 2 ? 10 : 0), { turns: [2] })).toBe(20)
  })

  it('пила срывается в начало, а остаток и до нуля идёт вперёд', () => {
    expect([saw(0, 180, 310, 512), saw(90, 180, 310, 512), saw(180, 180, 310, 512)]).toEqual([310, 411, 310])
    expect(wrap(-1, 1440)).toBe(1439)
  })
})

describe('числа из рассказа совпадают с графиками', () => {
  const reading = (id: string, signal: SignalId, t: number, ...done: string[]) => {
    const incident = files[`./${id}.ts`]!.incident
    return value(incident.signals.find((item) => item.id === signal)!, after(incident, ...done), t)
  }
  const said: [string, SignalId, number, number, string][] = [
    ['bad-release', 'errors', 5, 35, 'звонят из-за доли ошибок'],
    ['bad-release', 'cpu', 5, 22, 'процессор занят на 22 %'],
    ['disk-creep', 'disk', 800, 91, 'осталось 9 %'],
    ['disk-creep', 'disk', 1040, 100, 'место кончится через четыре часа'],
    ['db-connections', 'connections', 14, 97, 'соединений 97'],
    ['db-connections', 'errors', 14, 44, 'почти половина запросов, четыре копии из девяти'],
    ['slow-query', 'p95', 20, 10_000, 'каталог думает десять секунд'],
    ['memory-leak', 'memory', 719, 99.8, 'доходит ровно до предела'],
    ['pay-down', 'cpu', 12, 5, 'процессор занят на 5 %'],
    ['pay-down', 'connections', 12, 66, 'занято 66 соединений'],
    ['mail-queue', 'queue', 120, 1443, 'двенадцать в минуту два часа подряд'],
    ['cache-cold', 'cpu', 4, 100, 'процессор базы на 100 %'],
    ['sale-rush', 'rps', 6, 240, 'в шесть раз больше обычного'],
    ['sale-rush', 'cpu', 6, 100, 'процессор api на 100 %'],
    ['false-alarm', 'cpu', 5, 89, 'CPU выше 80 %'],
  ]
  it.each(said)('%s, %s в минуту %d: %d (%s)', (id, signal, t, expected) => {
    expect(Math.abs(reading(id, signal, t) - expected)).toBeLessThanOrEqual(expected * 0.02 + 0.5)
  })

  it('диск: если проспать, через четыре часа заказы перестают сохраняться, а потом встаёт вся база', () => {
    const { signals, lost } = files['./disk-creep.ts']!.incident
    const errors = signals.find((signal) => signal.id === 'errors')!
    const world = { done: {} }
    expect([1030, 1045, 1060].map((t) => errors.value(t, world))).toEqual([0.1, 30, 100])
    expect(lost(1030, world)).toBe(0)
    expect(lost(1045, world)).toBeGreaterThan(0)
  })

  it('время на часах в текстах то же, что на графиках', () => {
    const clocks = Object.fromEntries(incidents.map(([id, incident]) => [id, clockAt(incident, 0)]))
    expect(clocks).toEqual({
      'bad-release': '14:07', 'disk-creep': '09:20', 'db-connections': '15:26', 'slow-query': '19:00', 'memory-leak': '16:10', 'pay-down': '12:22',
      'mail-queue': '13:00', 'cache-cold': '11:16', 'sale-rush': '12:00', 'midnight-cert': '00:00', 'false-alarm': '03:00',
    })
  })

  it('api с утечкой падает ровно каждые три часа, а с гигабайтом памяти живёт десять с половиной', () => {
    const incident = files['./memory-leak.ts']!.incident
    const kills = (shift: Shift, to: number) => logsAt({ ...incident, alertAt: to }, shift.done, to).filter((entry) => entry.text.startsWith('Memory cgroup')).map((entry) => entry.t)
    expect(kills(start(incident), 1000)).toEqual([180, 360, 540, 720, 900])
    const [next] = kills(after(incident, 'limit'), 1500).filter((t) => t > 724)
    expect((next! - 720) / 60).toBeCloseTo(10.6, 1)
  })
})
