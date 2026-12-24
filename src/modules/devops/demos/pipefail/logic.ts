/** Скрипт из четырёх строк, вторая падает: база не отвечает. Что выполнится дальше и с каким кодом всё кончится. */
export type Wiring = 'pipe' | 'plain' | 'swallowed'
export interface Guards {
  /** set -e: остановиться на первой строке, которая закончилась не нулём. */
  e: boolean
  /** set -o pipefail: труба падает, если упала любая её часть. */
  pipefail: boolean
}

/** Как написана вторая строка. */
export const WIRINGS: readonly { id: Wiring; title: string; line: string; file: string }[] = [
  { id: 'pipe', title: 'через трубу', line: 'pg_dump shop | gzip > new.sql.gz', file: 'new.sql.gz' },
  { id: 'plain', title: 'без трубы', line: 'pg_dump shop > new.sql', file: 'new.sql' },
  { id: 'swallowed', title: 'с || true', line: 'pg_dump shop > new.sql || true', file: 'new.sql' },
]
const wiringOf = (id: Wiring) => WIRINGS.find((item) => item.id === id)!

export const scriptOf = (wiring: Wiring): string[] => ['cd /srv/backups', wiringOf(wiring).line, 'rm old.sql.gz', 'echo "Копия готова"']

/** Строка с предохранителями, какой её пишут в начале скрипта. */
export const guardLine = ({ e, pipefail }: Guards): string => (e || pipefail ? `set -${e ? 'e' : ''}${pipefail ? 'o pipefail' : ''}` : '# предохранителей нет')

/** ok - выполнена, failed - упала, skipped - до неё не дошло. */
export type LineState = 'ok' | 'failed' | 'skipped'

export interface Outcome {
  lines: LineState[]
  /** Код второй строки, каким его видит bash. */
  second: 0 | 1
  /** Код всего скрипта. */
  code: 0 | 1
  /** Уцелела ли вчерашняя копия. */
  oldKept: boolean
  /** Сегодняшний файл: база ничего не отдала, но файл стрелка создала. 20 байт весит сжатая пустота. */
  fresh: { name: string; bytes: 0 | 20 }
}

export function runScript(wiring: Wiring, { e, pipefail }: Guards): Outcome {
  const second = wiring === 'plain' || (wiring === 'pipe' && pipefail) ? 1 : 0
  const stopped = e && second === 1
  return {
    lines: ['ok', 'failed', stopped ? 'skipped' : 'ok', stopped ? 'skipped' : 'ok'],
    second,
    code: stopped ? 1 : 0,
    oldKept: stopped,
    fresh: { name: wiringOf(wiring).file, bytes: wiring === 'pipe' ? 20 : 0 },
  }
}

/** Что произошло и почему: одна-две фразы под картинкой. */
export function verdict(wiring: Wiring, guards: Guards): string {
  const { e, pipefail } = guards
  if (wiring === 'swallowed') return `\`|| true\` значит «и так сойдёт»: строка всегда кончается нулём.${e || pipefail ? ' Предохранители на неё не действуют.' : ''} Вчерашняя копия стёрта, новая пустая, а скрипт доволен.`
  if (wiring === 'plain')
    return e
      ? 'Трубы нет, поэтому хватило одного `-e`: команда вернула 1, и скрипт встал. Вчерашняя копия цела, а код 1 увидит тот, кто его запустил.'
      : 'Команда вернула 1, но без `-e` bash на это не смотрит и идёт дальше. Вчерашняя копия стёрта, новая пустая.'
  if (e && pipefail) return 'Труба вернула 1, и `-e` остановил скрипт на второй строке. Вчерашняя копия цела, а код 1 увидит тот, кто его запустил.'
  if (e) return '`-e` включён и молчит. Код трубы берут у последнего в ней, а `gzip` честно сжал пустоту и вернул 0. Скрипт пошёл дальше и стёр вчерашнюю копию.'
  if (pipefail) return 'Теперь труба вернула 1, но без `-e` на это никто не смотрит. Последней отработала `echo`, и у всего скрипта снова 0.'
  return '`pg_dump` упал, а скрипт пошёл дальше: стёр вчерашнюю копию и написал «Копия готова». Код 0, никто ничего не узнает.'
}
