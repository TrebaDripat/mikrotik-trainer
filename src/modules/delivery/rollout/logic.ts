/**
 * Выкатка по секундам: восемь копий магазина, поток покупателей и балансировщик, который раздаёт их по кругу.
 * Весь ход считается заново из плана, поэтому время можно отмотать назад и откатить раньше.
 */
export type Way = 'recreate' | 'rolling' | 'blue-green' | 'canary'
export type Build = 'good' | 'crash' | 'flaky'
export type Version = 'old' | 'new'

export interface Plan {
  way: Way
  build: Build
  /** Балансировщик спрашивает копию «ты готова?», прежде чем слать к ней людей. */
  check: boolean
  /** Секунда, на которой нажали «Откатить». */
  backAt?: number
  /** Канарейка: секунда, на которой новую версию пустили ко всем. */
  allAt?: number
}

export const COPIES = 8
export const PER_SECOND = 5
/** Сколько секунд магазин живёт на старой версии, прежде чем началась выкатка: на полосе видно, как было. */
export const LEAD = 3
/** Сколько копия просыпается: читает настройки, подключается к базе. */
export const WAKE = 5
/** Когда падает копия, которая не умеет запускаться. */
const CRASH = 2
/** По сколько копий меняют за раз. */
const PAIR = 2
/** К канарейке идёт каждый двадцатый: 5 %. */
export const CANARY_EVERY = 20
/** Дольше этого смотреть незачем: само ничего уже не изменится. */
export const LIMIT = 60
/** Сколько секунд показать после того, как всё закончилось. */
const TAIL = 4

export interface Copy {
  id: number
  version: Version
  /** Место в ряду своей версии, от 0 до 7: соседей погасили, а копия стоит где стояла. */
  slot: number
  state: 'waking' | 'ready' | 'crashed'
  /** Балансировщик шлёт сюда людей. */
  open: boolean
  /** Скольким ответила, хорошо или плохо. */
  served: number
}
export interface Visit {
  who: number
  /** null - отправить некуда: ни одной копии в раздаче. */
  copy: number | null
  version: Version | null
  ok: boolean
}
/**
 * Что происходит: before - ещё не начали, waking - ждём новые копии, spread - обе версии рядом, watch - канарейка
 * принимает своих 5 %, stuck - новые копии падают, done - новая версия у всех, back - откатываемся, returned - вернулись.
 */
export type Phase = 'before' | 'waking' | 'spread' | 'watch' | 'stuck' | 'done' | 'back' | 'returned'

export interface Frame {
  second: number
  copies: Copy[]
  visits: Visit[]
  phase: Phase
}

interface Unit extends Copy {
  born: number
}

const stateOf = ({ version, born }: Unit, second: number, build: Build): Copy['state'] => {
  if (version === 'new' && build === 'crash') return second - born >= CRASH ? 'crashed' : 'waking'
  return second - born >= WAKE ? 'ready' : 'waking'
}

export function simulate({ way, build, check, backAt = Infinity, allAt = Infinity }: Plan): Frame[] {
  let units: Unit[] = []
  let ids = 0
  /** Две сцены: какая из них открыта покупателям. */
  let live: Version = 'old'
  let [turn, who, onNew] = [0, 0, 0]
  let end = Infinity
  const frames: Frame[] = []

  const of = (version: Version) => units.filter((unit) => unit.version === version)
  const launch = (version: Version, count: number, born: number) => {
    for (let i = 0; i < count; i++) {
      const taken = of(version).map((unit) => unit.slot)
      const slot = Array.from({ length: COPIES }, (_, at) => at).find((at) => !taken.includes(at))!
      units.push({ id: ++ids, version, slot, born, state: 'waking', open: false, served: 0 })
    }
  }
  const drop = (gone: Unit[]) => {
    units = units.filter((unit) => !gone.includes(unit))
  }
  launch('old', COPIES, -WAKE)

  for (let second = 0; second <= end; second++) {
    const back = second >= backAt
    const to: Version = back ? 'old' : 'new'
    for (const unit of units) unit.state = stateOf(unit, second, build)

    /** Замена по частям: сначала дождаться начатых копий, потом погасить столько же старых и начать следующие. */
    const swap = () => {
      const [fresh, stale] = [of(to), units.filter((unit) => unit.version !== to)]
      drop(stale.filter((unit) => unit.state !== 'ready'))
      if (!fresh.every((unit) => (check ? unit.state === 'ready' : unit.born < second))) return
      drop(stale.filter((unit) => units.includes(unit)).slice(0, Math.max(0, units.length - COPIES)))
      // Дыру закрывают сразу, иначе меняют по две.
      launch(to, Math.min(COPIES - fresh.length, Math.max(PAIR, COPIES - units.length)), second)
    }

    if (second >= LEAD) {
      const fresh = of('new')
      if (way === 'rolling' || (way === 'canary' && second >= allAt)) swap()
      else if (way === 'recreate') {
        const stale = units.filter((unit) => unit.version !== to)
        if (stale.length) drop(stale)
        else if (!units.length) launch(to, COPIES, second)
      } else if (back) {
        live = 'old'
        drop(fresh)
      } else if (!fresh.length) launch('new', way === 'canary' ? 1 : COPIES, second)
      else if (way === 'blue-green' && fresh.every((unit) => (check ? unit.state === 'ready' : unit.born < second))) live = 'new'
    }
    for (const unit of units) unit.open = (way !== 'blue-green' || unit.version === live) && (!check || unit.state === 'ready')

    const watch = way === 'canary' && !back && second >= LEAD && second < allAt
    const pool = units.filter((unit) => unit.open)
    const visits: Visit[] = []
    for (let i = 0; i < PER_SECOND; i++) {
      who++
      const canary = watch ? pool.find((unit) => unit.version === 'new') : undefined
      const usual = canary ? pool.filter((unit) => unit !== canary) : pool
      const unit = canary && who % CANARY_EVERY === 0 ? canary : usual[turn++ % Math.max(1, usual.length)]
      if (!unit) {
        visits.push({ who, copy: null, version: null, ok: false })
        continue
      }
      unit.served++
      if (unit.version === 'new') onNew++
      const broken = unit.version === 'new' && build === 'flaky' && onNew % 3 === 0
      visits.push({ who, copy: unit.id, version: unit.version, ok: unit.state === 'ready' && !broken })
    }

    const phase = ((): Phase => {
      if (second < LEAD) return 'before'
      const fresh = of('new')
      const calm = pool.length >= COPIES && units.every((unit) => unit.state === 'ready')
      if (back) return !fresh.length && calm ? 'returned' : 'back'
      if (watch) return fresh.some((unit) => unit.open) ? 'watch' : fresh.some((unit) => unit.state === 'crashed') ? 'stuck' : 'waking'
      const alone = way === 'blue-green' ? live === 'new' : !of('old').length
      if (fresh.some((unit) => unit.state === 'crashed') && (check || alone)) return 'stuck'
      if (alone && fresh.length === COPIES && calm) return 'done'
      return way === 'recreate' || way === 'blue-green' ? 'waking' : 'spread'
    })()
    frames.push({ second, copies: units.map(({ id, version, slot, state, open, served }) => ({ id, version, slot, state, open, served })), visits, phase })

    // Кнопку ещё нажмут: останавливаться рано.
    const planned = [backAt, allAt].some((at) => at !== Infinity && second < at)
    if (end !== Infinity || planned) continue
    if (phase === 'returned' || (phase === 'done' && build === 'good')) end = second + TAIL
    else if (second >= LIMIT && (phase === 'done' || phase === 'stuck' || phase === 'watch')) end = second
  }
  return frames
}

export interface Outcome {
  total: number
  /** Скольким досталась новая версия. */
  onNew: number
  failed: number
  /** Сколько из них ошиблись на новой версии. */
  failedNew: number
  /** Сколько копий держали сверх обычных восьми. */
  extra: number
  /** Секунды от кнопки «Откатить» до последнего покупателя на старой версии; null - не откатывали или ещё не вернулись. */
  back: number | null
  phase: Phase
}

/** Счёт на эту секунду. */
export function outcomeAt(frames: Frame[], { backAt }: Plan, second = frames.length - 1): Outcome {
  const seen = frames.slice(0, second + 1)
  const visits = seen.flatMap((frame) => frame.visits)
  const returned = seen.find((frame) => frame.phase === 'returned')
  return {
    total: visits.length,
    onNew: visits.filter((visit) => visit.version === 'new').length,
    failed: visits.filter((visit) => !visit.ok).length,
    failedNew: visits.filter((visit) => !visit.ok && visit.version === 'new').length,
    extra: Math.max(0, ...seen.map((frame) => frame.copies.length - COPIES)),
    back: returned && backAt !== undefined ? returned.second - backAt + 1 : null,
    phase: seen.at(-1)!.phase,
  }
}

/** Какая доля людей идёт сейчас к новым копиям, от 0 до 1. */
export function shareOfNew({ copies, phase }: Frame): number {
  const open = copies.filter((copy) => copy.open)
  const fresh = open.filter((copy) => copy.version === 'new').length
  return phase === 'watch' ? 1 / CANARY_EVERY : open.length ? fresh / open.length : 0
}

/** Доля в процентах: «4,8 %». */
export const percent = (part: number, total: number) => `${(total ? Math.round((part / total) * 1000) / 10 : 0).toLocaleString('ru')} %`

/** Новая хорошая версия у всех, и никто не увидел ошибки. */
export const zeroReached = (plan: Plan): boolean => {
  const { phase, failed } = outcomeAt(simulate(plan), plan)
  return plan.build === 'good' && phase === 'done' && failed === 0
}

/** Плохую версию увидели, но не больше 5 % покупателей, и её убрали. Никто не увидел - спасла проверка, а не канарейка. */
export const canaryReached = (plan: Plan): boolean => {
  const { phase, onNew, total } = outcomeAt(simulate(plan), plan)
  return plan.way === 'canary' && plan.build !== 'good' && phase === 'returned' && onNew > 0 && onNew / total <= 1 / CANARY_EVERY
}
