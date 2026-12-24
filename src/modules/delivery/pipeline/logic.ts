import { CHANGES, changeById, type ChangeId } from './changes'

/** Лента: этапы по порядку и где на ней остановится каждая правка. Без картинки. */
export type StageId = 'lint' | 'leaks' | 'test' | 'build' | 'scan' | 'staging' | 'approve' | 'prod'

export interface Stage {
  id: StageId
  name: string
  /** Сколько времени уходит вместе с подъёмом чистой машины. */
  seconds: number
  /** Берёт готовый образ: до сборки ему не с чем работать. */
  needsImage?: true
  does: string
}

export const STAGES: Record<StageId, Stage> = {
  lint: { id: 'lint', name: 'Проверка текста', seconds: 15, does: '[[linter|Линтер]] читает программу как текст и не запускает её. Видит опечатки и забытые переменные, но не знает, что программа должна делать.' },
  leaks: { id: 'leaks', name: 'Поиск секретов', seconds: 15, does: 'Ищет пароли и ключи во всей истории Git, а не только в последней правке.' },
  test: { id: 'test', name: 'Тесты', seconds: 120, does: 'Запускает куски программы и сверяет ответ с верным. Видит только то, на что написан [[unit-test|тест]].' },
  build: { id: 'build', name: 'Сборка образа', seconds: 90, does: 'Упаковывает программу в [[image|образ]] и кладёт его в [[registry|реестр]]. Собирают один раз: дальше едет эта же коробка.' },
  scan: { id: 'scan', name: 'Проверка образа', seconds: 40, needsImage: true, does: 'Сверяет всё, что лежит внутри образа, со списком известных дыр. Дырам дают номера: [[cve|CVE]] и цифры.' },
  staging: { id: 'staging', name: 'Staging', seconds: 100, needsImage: true, does: 'Ставит образ на [[staging|репетицию]]: те же программы и настройки, что в проде, но без покупателей.' },
  approve: { id: 'approve', name: 'Ручное «да»', seconds: 420, does: 'Человек решает, когда ехать в прод. Ошибок он не ищет: к нему приходит уже проверенное.' },
  prod: { id: 'prod', name: 'Прод', seconds: 100, needsImage: true, does: 'Ставит тот же самый образ покупателям.' },
}

export interface Line {
  order: StageId[]
  on: Record<StageId, boolean>
}

/** С этого начинают многие: собрать и выложить. Проверки уже стоят у ленты, но выключены, и порядок у них неудачный. */
export const START_LINE: Line = {
  order: ['test', 'build', 'lint', 'scan', 'leaks', 'staging', 'approve', 'prod'],
  on: { lint: false, leaks: false, test: false, build: true, scan: false, staging: false, approve: false, prod: true },
}

export const enabled = (line: Line): StageId[] => line.order.filter((id) => line.on[id])
export const toggle = (line: Line, id: StageId): Line => (id === 'prod' ? line : { ...line, on: { ...line.on, [id]: !line.on[id] } })

/** Прод всегда последний, за него этап не уедет. */
export function move(line: Line, id: StageId, by: -1 | 1): Line {
  const from = line.order.indexOf(id)
  const to = from + by
  if (id === 'prod' || to < 0 || to >= line.order.length - 1) return line
  const order = [...line.order]
  ;[order[from], order[to]] = [order[to]!, order[from]!]
  return { ...line, order }
}

export interface Trip {
  change: ChangeId
  /** Этапы, на которых правка побывала, вместе с последним. */
  path: StageId[]
  /** caught - поймали, no-image - этапу не с чем работать, shop - доехала до покупателей. */
  end: 'caught' | 'no-image' | 'shop'
  /** Сколько Илья ждал ответа. */
  seconds: number
}

/** Этап без образа падает почти сразу, а не за своё обычное время. */
const QUICK_FAIL = 10

export function travel(line: Line, change: ChangeId): Trip {
  const path: StageId[] = []
  let seconds = 0
  for (const id of enabled(line)) {
    const hasImage = path.includes('build')
    path.push(id)
    if (STAGES[id].needsImage && !hasImage) return { change, path, end: 'no-image', seconds: seconds + QUICK_FAIL }
    seconds += STAGES[id].seconds
    if (changeById(change).caughtBy === id) return { change, path, end: 'caught', seconds }
  }
  return { change, path, end: 'shop', seconds }
}

/** Плохая правка у покупателей: дошла и при этом с изъяном. */
export const harmful = (trip: Trip) => trip.end === 'shop' && changeById(trip.change).flawed

export interface Score {
  /** Сколько плохих правок дошло и сколько всего отправлено плохих. */
  reached: number
  flawed: number
  /** Сколько часов команда разгребает то, что дошло. */
  hours: number
  /** Через сколько секунд Илья в среднем узнаёт об ошибке, если её поймал конвейер. */
  answer: number | null
  /** Сколько едет хорошая правка; null - не доедет. */
  road: number | null
}

export function score(line: Line, sent: readonly ChangeId[]): Score {
  const trips = sent.map((id) => travel(line, id))
  const bad = trips.filter(harmful)
  const caught = trips.filter((trip) => trip.end === 'caught')
  const good = travel(line, 'mug')
  return {
    reached: bad.length,
    flawed: sent.filter((id) => changeById(id).flawed).length,
    hours: bad.reduce((sum, trip) => sum + changeById(trip.change).hours, 0),
    answer: caught.length ? Math.round(caught.reduce((sum, trip) => sum + trip.seconds, 0) / caught.length) : null,
    road: good.end === 'shop' ? good.seconds : null,
  }
}

/** Цель стенда: всё, что вообще можно поймать, поймано, а хорошая правка доехала. */
export const goalReached = (line: Line, sent: readonly ChangeId[]): boolean =>
  CHANGES.filter((change) => change.caughtBy || !change.flawed).every((change) => sent.includes(change.id) && travel(line, change.id).end === (change.caughtBy ? 'caught' : 'shop'))

/** Быстрые проверки вперёд, потом сборка и всё, чему нужен образ. */
export function fastest(line: Line): Line {
  const early = (['lint', 'leaks', 'test'] as const).toSorted((a, b) => STAGES[a].seconds - STAGES[b].seconds)
  return { ...line, order: [...early, 'build', 'scan', 'staging', 'approve', 'prod'] }
}

export function duration(seconds: number): string {
  const [min, sec] = [Math.floor(seconds / 60), seconds % 60]
  return [min > 0 && `${min} мин`, (sec > 0 || min === 0) && `${sec} с`].filter(Boolean).join(' ')
}

/** Что делать дальше: одна самая полезная мысль о ленте целиком. chosen - правка, о которой уже сказано рядом. */
export function advice(line: Line, sent: readonly ChangeId[], chosen?: ChangeId): string {
  const good = travel(line, 'mug')
  if (good.end === 'no-image') {
    const stuck = STAGES[good.path.at(-1)!].name
    return line.on.build ? `На этапе «${stuck}» встанет даже хорошая: образ собирают позже, и работать не с чем. Передвинь этап за сборку.` : `Сборка выключена, и этапу «${stuck}» нечего взять. Не доедет даже хорошая правка.`
  }
  const leaked = CHANGES.filter((change) => change.caughtBy && sent.includes(change.id) && travel(line, change.id).end === 'shop')
  const first = leaked.find((change) => change.id === chosen) ?? leaked[0]
  if (first) return `${first.id === chosen ? 'Такое' : `Мимо проехала «${first.name}», такое`} видит этап «${STAGES[first.caughtBy!].name}», а он выключен.`
  if (!goalReached(line, sent)) return 'Пока ничего плохого не прошло. Отправь остальные правки и посмотри, все ли остановятся.'
  const [now, best] = [score(line, sent).answer!, score(fastest(line), sent).answer!]
  if (best < now) return `Поймано всё, что можно. Поставь короткие проверки в начало: Илья узнает об ошибке в среднем через ${duration(best)}, а не через ${duration(now)}.`
  return 'Поймано всё, что можно, и короткие проверки стоят первыми: быстрее Илья об ошибке не узнает.'
}

/** Чем кончилось для одной правки. */
export function verdict(trip: Trip): string {
  const { name, flawed } = changeById(trip.change)
  const stage = STAGES[trip.path.at(-1)!].name
  if (trip.end === 'caught') return `«${name}» снята с ленты на этапе «${stage}» через ${duration(trip.seconds)}.`
  if (trip.end === 'no-image') return `«${name}» встала на этапе «${stage}»: образа ещё нет.`
  return flawed ? `«${name}» у покупателей. Ни один включённый этап ничего не заметил.` : `«${name}» доехала до покупателей за ${duration(trip.seconds)}.`
}

/** Едущие правки: tick - сколько шагов сделала первая, остальные идут следом по одной. */
export interface Ride {
  ids: ChangeId[]
  tick: number
}
export const rideLength = (line: Line, ids: readonly ChangeId[]) => Math.max(...ids.map((id, at) => at + travel(line, id).path.length))

/** Где сейчас правка: в стопке, на ленте под этапом, снята с ленты у этапа или у покупателей. */
export type Spot = { at: 'stack' } | { at: 'belt' | 'bin'; stage: StageId } | { at: 'shop' }

export function spotOf(line: Line, sent: readonly ChangeId[], ride: Ride | null, change: ChangeId): Spot {
  const trip = travel(line, change)
  const place = ride?.ids.indexOf(change) ?? -1
  if (ride && place >= 0) {
    const step = ride.tick - place
    if (step < 0) return { at: 'stack' }
    const stage = trip.path[step]
    if (stage) return { at: 'belt', stage }
  } else if (!sent.includes(change)) return { at: 'stack' }
  return trip.end === 'shop' ? { at: 'shop' } : { at: 'bin', stage: trip.path.at(-1)! }
}
