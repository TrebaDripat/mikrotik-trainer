import { plural } from '@/shared/plural'

/** Две минуты из жизни контейнера: когда программа проснулась, что ответила на пробы и кто потерял терпение. */
export const END = 120

export interface Setup {
  /** Сколько секунд программа запускается. */
  boot: number
  /** liveness: periodSeconds и failureThreshold. */
  period: number
  failures: number
  readiness: boolean
  startup: boolean
}
export const START: Setup = { boot: 40, period: 10, failures: 3, readiness: true, startup: false }

/** startupProbe в этой картинке: вопрос каждые 5 секунд, до 30 раз. */
export const PATIENT = { period: 5, failures: 30 }
const READY_EVERY = 5

export interface Answer {
  at: number
  ok: boolean
}
/** Один запуск контейнера, секунды от начала картинки. */
export interface Run {
  from: number
  /** Программа начала отвечать; null - не дожила. */
  upAt: number | null
  /** К поду пустили людей. */
  openAt: number | null
  /** liveness потеряла терпение. */
  killedAt: number | null
  startup: Answer[]
  liveness: Answer[]
  readiness: Answer[]
}

/** Вопросы через равные промежутки, пока не кончится картинка. */
function ask(from: number, every: number, up: number): Answer[] {
  const answers: Answer[] = []
  for (let at = from + every; at <= END; at += every) answers.push({ at, ok: at >= up })
  return answers
}

function live(from: number, { boot, period, failures, readiness, startup }: Setup): Run {
  const up = from + boot
  const asked = startup ? ask(from, PATIENT.period, up) : []
  const woke = asked.findIndex((answer) => answer.ok)
  /** Пока startup не услышит «да», две другие пробы молчат. */
  const begin = startup ? (asked[woke]?.at ?? END) : from
  const alive = ask(begin, period, up)
  const last = alive[failures - 1]
  const killedAt = last && !last.ok ? last.at : null
  const seen = ({ at }: Answer) => killedAt === null || at <= killedAt
  // После startup первый вопрос о готовности задают сразу, а не через период.
  const ready = readiness ? [...(startup && begin < END ? [{ at: begin, ok: true }] : []), ...ask(begin, READY_EVERY, up)].filter(seen) : []
  const openAt = readiness ? (ready.find((answer) => answer.ok)?.at ?? null) : begin
  return { from, upAt: killedAt !== null && killedAt < up ? null : up, openAt, killedAt, startup: woke < 0 ? asked : asked.slice(0, woke + 1), liveness: alive.filter(seen), readiness: ready }
}

/** Первый перезапуск сразу, дальше паузы 10, 20, 40 секунд. */
export function simulate(setup: Setup): Run[] {
  const runs: Run[] = []
  for (let from = 0; from < END; ) {
    const run = live(from, setup)
    runs.push(run)
    if (run.killedAt === null) break
    from = run.killedAt + (runs.length === 1 ? 0 : 10 * 2 ** (runs.length - 2))
  }
  return runs
}

const seconds = (count: number) => `${count} ${plural(count, 'секунда', 'секунды', 'секунд')}`

export function told(setup: Setup): string {
  const { boot, period, failures, readiness, startup } = setup
  const patience = period * failures
  const [run] = simulate(setup)
  if (run!.killedAt !== null) {
    const early = readiness ? '' : ' Без readiness людей пускают в каждую попытку, и все они видят ошибки.'
    return `Программе на запуск нужно ${seconds(boot)}, а liveness терпит ${patience}. Контейнер убивают, не дождавшись, и всё идёт сначала, а паузы между попытками растут. В списке подов это \`CrashLoopBackOff\`.${early}`
  }
  if (!readiness && !startup) return `Без readiness под считается готовым сразу после запуска. Первые ${seconds(boot)} люди стучатся в программу, которая ещё не проснулась, и видят ошибки.`
  const slow = `Настоящее зависание liveness заметит примерно за ${seconds(patience)}.`
  if (startup) return `Пока startup не услышит первое «да», остальные пробы молчат, поэтому на запуск есть ${PATIENT.period * PATIENT.failures} секунд. Людей пустили на ${run!.openAt}-й. ${slow}`
  if (patience >= 60) return `Программа успела, людей пустили на ${run!.openAt}-й секунде. Но у такого терпения есть цена. ${slow} Для долгого запуска лучше включить startup, а liveness оставить строгой.`
  return `Программа ответила раньше, чем у liveness кончилось терпение, и readiness пустила людей на ${run!.openAt}-й секунде. ${slow}`
}
