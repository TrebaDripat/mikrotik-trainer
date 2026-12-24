import type { WorkId } from '@/shared/devops/works'
import { randomFrom } from '@/shared/random'
import type { Action, Incident, LogLine, Signal, SignalId, World } from './types'

/**
 * Дежурство без экрана: как идёт время, что показывают графики и журналы к этой минуте, чем кончилась смена.
 * Минуты везде считаются от начала беды, как в types.ts. Всё из данных и зерна: тот же ход смены даёт тот же рисунок.
 */
type Done = World['done']

/** Мир, каким он был в минуту t: действие, которое подействует позже, прошлого не меняет. */
export function worldAt(done: Done, t: number): World {
  const later = Object.values(done).some((minute) => minute! > t)
  return { done: later ? Object.fromEntries(Object.entries(done).filter(([, minute]) => minute! <= t)) : done }
}

// ---------- часы ----------

const pad = (value: number) => String(value).padStart(2, '0')

/** Минута по часам сервера: 0 - полночь того дня, когда зазвонил телефон, вчерашние меньше нуля. */
export function clockMinute({ clock, alertAt }: Incident, t: number): number {
  const [hours, minutes] = clock.split(':').map(Number)
  return Math.floor(hours! * 60 + minutes! - alertAt + t)
}

/** 02:47. */
export function clockAt(incident: Incident, t: number): string {
  const minute = ((clockMinute(incident, t) % 1440) + 1440) % 1440
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`
}

/** Какой это день: 0 - тот, когда зазвонил телефон, -1 - вчера. */
export const dayAt = (incident: Incident, t: number) => Math.floor(clockMinute(incident, t) / 1440)

/** Число и месяц. День звонка в учебном мире - вторник, 16 марта 2027 года. */
export const dateAt = (incident: Incident, t: number) => new Date(Date.UTC(2027, 2, 16 + dayAt(incident, t)))

// ---------- сигналы ----------

const SHARES: readonly SignalId[] = ['errors', 'cpu', 'memory', 'disk']
const COUNTS: readonly SignalId[] = ['connections', 'queue']
/** Проценты: выше ста не бывает. */
export const isShare = (id: SignalId) => SHARES.includes(id)

/** Насколько дрожит сигнал, доля от значения. Диск заполняется ровно. */
const SHAKE: Record<SignalId, number> = { rps: 0.07, errors: 0.12, p50: 0.07, p95: 0.1, cpu: 0.1, memory: 0.012, disk: 0, connections: 0.05, queue: 0.03 }

const hash = (text: string) => [...text].reduce((seed, char) => Math.imul(seed ^ char.codePointAt(0)!, 16777619), 2166136261) >>> 0

/** Граница бывает и снизу: если в спокойное время значение выше неё, то плохо - это провалиться под неё. */
export const boundBelow = (signal: Signal) => signal.limit !== undefined && signal.value(-1, { done: {} }) > signal.limit

/** За границей ли значение. Без границы плохого нет. */
export const isBad = (signal: Signal, value: number) => signal.limit !== undefined && (boundBelow(signal) ? value <= signal.limit : value >= signal.limit)

export interface View {
  /** Левый и правый край графиков. */
  from: number
  to: number
  /** Через сколько минут стоят точки: 1, пока беда короче пары часов. */
  step: number
}

/** Что помещается на графики: спокойное время до беды, сама беда и место справа, куда дорисуются новые минуты. */
export function viewOf({ alertAt }: Incident, now: number): View {
  const from = -Math.max(20, Math.round(alertAt * 0.4))
  const seen = alertAt - from
  const ahead = Math.max(12, Math.round(seen * 0.35))
  // Место прибавляется порциями: если двигать край каждую минуту, прыгали бы все графики сразу.
  return { from, to: alertAt + ahead * Math.ceil((now - alertAt + 1) / ahead), step: Math.ceil(seen / 180) }
}

/** Что показал бы график в минуту t: чистое значение и дрожание, одно и то же при каждом взгляде. */
export function read(incident: Incident, signal: Signal, done: Done, t: number): number {
  const raw = signal.value(t, worldAt(done, t))
  const clean = Number.isFinite(raw) ? Math.max(0, COUNTS.includes(signal.id) ? Math.round(raw) : raw) : 0
  const random = randomFrom(hash(`${incident.id} ${signal.of} ${signal.id}`) + t)() * 2 - 1
  // Соединения дрожат только вниз: мест в базе столько, сколько есть, и лишнего не занять.
  const swing = signal.id === 'connections' ? -Math.abs(random) : random
  // У долей дрожание гаснет к краям: занятый целиком процессор не скачет, и ни один запрос из ста - это ровно ноль.
  const room = isShare(signal.id) ? Math.max(0, 1 - clean / 100) : 1
  // На длинном отрезке точка - среднее за несколько минут, а среднее дрожит слабее.
  const calm = Math.sqrt(viewOf(incident, incident.alertAt).step)
  const shaken = clean + (clean * SHAKE[signal.id] * room * swing) / calm
  const value = COUNTS.includes(signal.id) ? Math.round(shaken) : shaken
  // Дрожание не переводит значение через границу: иначе рисунок говорил бы одно, а подпись рядом другое.
  return isBad(signal, value) === isBad(signal, clean) ? value : clean
}

export interface Point {
  t: number
  v: number
}

/** Точки графика от левого края до этой минуты. */
export function pointsOf(incident: Incident, signal: Signal, done: Done, now: number): Point[] {
  const { from, step } = viewOf(incident, now)
  const minutes = Array.from({ length: now - from + 1 }, (_, index) => from + index)
  const point = (t: number) => ({ t, v: read(incident, signal, done, t) })
  if (step === 1) return minutes.map(point)
  // Точек меньше, чем минут, но короткий всплеск пропасть не должен: у скачка остаются обе стороны.
  const clean = minutes.map((t) => signal.value(t, worldAt(done, t)))
  const sharp = (Math.max(...clean) - Math.min(...clean)) * 0.1
  const jumps = (index: number) => index > 0 && index < clean.length && Math.abs(clean[index]! - clean[index - 1]!) > sharp
  return minutes.filter((t, index) => t % step === 0 || t === from || t === now || jumps(index) || jumps(index + 1)).map(point)
}

// ---------- журналы ----------

export interface LogEntry {
  key: string
  t: number
  second: number
  service: string
  level: LogLine['level']
  text: string
}

/** Когда строка попадала в журнал: повторы идут от from с шагом every, строка без every - один раз, как только условие выполнится. */
function timesOf(line: LogLine, done: Done, oldest: number, now: number): number[] {
  const fits = (t: number) => !line.when || line.when(t, worldAt(done, t))
  const every = line.every !== undefined && line.every > 0 ? line.every : null
  const times: number[] = []
  // Повторы старше левого края графиков не нужны, а одиночная строка может быть важной уликой.
  const first = every && line.from < oldest ? Math.ceil((oldest - line.from) / every) : 0
  for (let index = first; ; index++) {
    const t = line.from + index * (every ?? 1)
    if (Math.floor(t) > now) return times
    if (!fits(t)) continue
    times.push(t)
    if (!every) return times
  }
}

/** Все журналы магазина к этой минуте, от старых строк к новым. */
export function logsAt(incident: Incident, done: Done, now: number): LogEntry[] {
  const { from } = viewOf(incident, now)
  // Строки с одним началом и шагом - одно событие: база отказала, и api в ту же секунду записал свою ошибку.
  const eventOf = (line: LogLine) => `${line.from} ${line.every}`
  const events = [...new Set(incident.logs.map(eventOf))]
  return incident.logs
    .flatMap((line, index) => {
      const event = events.indexOf(eventOf(line))
      const seed = hash(`${incident.id} log ${event}`)
      const slot = Math.min(1, line.every ?? 1) * 60
      return timesOf(line, done, from, now).map((time): LogEntry => {
        const t = Math.floor(time)
        const random = randomFrom(seed + Math.round(time * 60))()
        // Внутри минуты события идут так, как записаны в происшествии: сначала причина, потом следствие.
        const second = Math.min(59, Math.floor((time - t) * 60 + (slot * (event + random)) / events.length))
        return { key: `${index} ${time}`, t, second, service: line.service, level: line.level, text: line.text }
      })
    })
    .sort((a, b) => a.t - b.t || a.second - b.second)
}

/** Строки одной службы (null - всех) со словом в тексте. Большие и маленькие буквы не различаются. */
export function filterLogs(entries: LogEntry[], service: string | null, word: string): LogEntry[] {
  const needle = word.trim().toLowerCase()
  return entries.filter((entry) => (service === null || entry.service === service) && (!needle || `${entry.service} ${entry.level} ${entry.text}`.toLowerCase().includes(needle)))
}

/** Сколько заказов пропало с начала беды. */
export function lostBy(incident: Incident, done: Done, now: number): number {
  let lost = 0
  for (let t = 0; t < now; t++) lost += Math.max(0, incident.lost(t, worldAt(done, t)))
  return Math.round(lost)
}

// ---------- смена ----------

/** Смена: обычные данные, переживают обновление страницы. */
export interface Shift {
  id: WorkId
  /** Трубку взяли. До этого часы стоят. */
  taken: boolean
  /** Минута, которая сейчас на часах. */
  now: number
  done: Done
  /** Минута, когда работа вернулась. */
  back: number | null
  /** Выбранные ответы о причине и о том, как не повторить, по порядку. */
  cause: number[]
  prevent: number[]
  /** Разбор открыт. */
  read: boolean
}

/** Телефон зазвонил, трубку ещё не взяли. */
export const begin = ({ id, alertAt }: Incident): Shift => ({ id, taken: false, now: alertAt, done: {}, back: null, cause: [], prevent: [], read: false })

/** Сколько минут после возвращения работы ещё смотрят на графики: держится ли. */
const WATCH = 5

/** Проходят минуты. Работа вернулась - часы останавливаются. */
export function wait(incident: Incident, shift: Shift, minutes: number): Shift {
  if (shift.back !== null) return shift
  const now = shift.now + minutes
  for (let t = shift.now + 1; t <= now; t++) if (incident.recovered(t, worldAt(shift.done, t))) return { ...shift, back: t, now: Math.max(now, t + WATCH) }
  return { ...shift, now }
}

/** Сделать что-то: пока делаешь, время идёт, действует в последнюю минуту. */
export function act(incident: Incident, shift: Shift, id: string): Shift {
  const action = incident.actions.find((item) => item.id === id)
  if (!action || shift.back !== null || shift.done[id] !== undefined) return shift
  const minutes = Math.max(1, action.minutes)
  return wait(incident, { ...shift, done: { ...shift.done, [id]: shift.now + minutes } }, minutes)
}

export function answer(shift: Shift, question: 'cause' | 'prevent', option: number): Shift {
  return shift[question].includes(option) ? shift : { ...shift, [question]: [...shift[question], option] }
}

/** Смена засчитана: работа вернулась, и на оба вопроса ответили верно. */
export const isSolved = ({ cause, prevent }: Incident, shift: Shift) => shift.back !== null && shift.cause.includes(cause.right) && shift.prevent.includes(prevent.right)

// ---------- итог ----------

export interface Deed {
  action: Action
  /** Минута, когда подействовало. */
  t: number
  /** Номер по порядку: он же стоит на графиках. */
  number: number
}

/** Сделанное по порядку. */
export function deedsOf({ actions }: Incident, done: Done): Deed[] {
  return actions
    .flatMap((action) => (done[action.id] === undefined ? [] : [{ action, t: done[action.id]! }]))
    .sort((a, b) => a.t - b.t)
    .map((deed, index) => ({ ...deed, number: index + 1 }))
}

export interface Summary {
  /** Минут от звонка до возвращения работы. */
  minutes: number
  /** Минут от начала беды. */
  trouble: number
  lost: number
  /** Минут, которые съели действия без пользы. */
  wasted: number
}

export function summaryOf(incident: Incident, { back, done }: Shift): Summary | null {
  if (back === null) return null
  const useless = deedsOf(incident, done).filter(({ action, t }) => t <= back && (action.effect === 'nothing' || action.effect === 'harm'))
  return {
    minutes: back - incident.alertAt,
    trouble: back,
    lost: lostBy(incident, done, back),
    wasted: useless.reduce((sum, { action }) => sum + Math.max(1, action.minutes), 0),
  }
}

/** Чем кончилась смена. Если заказы шли всё время, то магазин и не останавливался: возвращать было нечего. */
export const wonText = (incident: Incident, { done, back, now }: Shift) => (lostBy(incident, done, back ?? now) > 0 ? 'Работа вернулась' : 'Справились')

export interface Moment {
  kind: 'change' | 'start' | 'alert' | 'deed' | 'back'
  t: number
  text: string
  /** Только у сделанного дежурным. */
  deed?: Deed
}

/** Хронология для разбора: что меняли, когда началось, когда позвонили и что сделал дежурный. */
export function timelineOf(incident: Incident, shift: Shift): Moment[] {
  const { from } = viewOf(incident, shift.now)
  const moments: Moment[] = [
    ...incident.changes.filter(({ before }) => -before >= from).map(({ before, text }): Moment => ({ kind: 'change', t: -before, text })),
    { kind: 'start', t: 0, text: incident.people },
    { kind: 'alert', t: incident.alertAt, text: 'Звонок дежурному' },
    ...deedsOf(incident, shift.done).map((deed): Moment => ({ kind: 'deed', t: deed.t, text: deed.action.label, deed })),
    ...(shift.back === null ? [] : [{ kind: 'back', t: shift.back, text: wonText(incident, shift) } satisfies Moment]),
  ]
  return moments.sort((a, b) => a.t - b.t)
}
