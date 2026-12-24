import { answerApi, SHOP } from '@/core/shell/shop'
import { changeById } from './changes'
import { COMMAND, type System } from './files'
import { duration, STAGES, type StageId, type Trip } from './logic'
import { bar, boxTable, COMMIT, crash, WORK_DIR } from './print'

/** Журнал одного этапа для одной правки: что напечатала программа и на что в этом смотреть. */
export interface StageLog {
  lines: string[]
  ok: boolean
  look: string
}

const HEALTH = answerApi({ version: SHOP.versions.next, dbError: null, diskFull: false, orders: SHOP.orders }, 'GET', '/api/health').body
const deployed = (place: 'staging' | 'production') => [`${place}: ставлю новый образ, жду ответа от /api/health`, HEALTH, `${place}: готово`]

/** Что печатает этап, которому всё понравилось. */
const PASSED: Record<StageId, string[]> = {
  lint: ['All checks passed!'],
  leaks: ['INF no leaks found'],
  test: [
    bar('test session starts'),
    'platform linux -- Python 3.14.2, pytest-9.2.0, pluggy-1.6.0',
    `rootdir: ${WORK_DIR}`,
    'collected 12 items',
    '',
    'tests/test_orders.py ............                                        [100%]',
    '',
    bar('12 passed in 68.02s (0:01:08)'),
  ],
  build: ['#9 [5/5] COPY . .', '#9 DONE 0.1s', '#10 exporting to image', '#10 DONE 6.2s'],
  scan: ['Report Summary', '', ...boxTable(['Target', 'Type', 'Vulnerabilities', 'Secrets'], [[`${SHOP.registry}/api:${COMMIT.slice(0, 7)}… (debian 13.2)`, 'debian', '0', '-'], ['Python', 'python-pkg', '0', '-']])],
  staging: deployed('staging'),
  approve: ['Можно выкатывать'],
  prod: deployed('production'),
}

const PROMPT: Record<System, string> = { github: 'Run ', gitlab: '$ ' }
const FAILED: Record<System, string> = { github: 'Error: Process completed with exit code 1.', gitlab: 'ERROR: Job failed: exit code 1' }
const FOLDER: Record<System, string> = { github: '/home/runner/work/shop/shop', gitlab: '/builds/shop/shop' }

/** null - правка на этом этапе не была. */
export function logOf(trip: Trip, stage: StageId, system: System): StageLog | null {
  if (!trip.path.includes(stage)) return null
  const change = changeById(trip.change)
  const command = PROMPT[system] + COMMAND[system][stage]
  const last = stage === trip.path.at(-1)
  const say = (lines: string[], ok: boolean, look: string): StageLog => ({
    lines: [command, ...lines, ...(ok ? (system === 'gitlab' ? ['Job succeeded'] : []) : [FAILED[system]])].map((line) => line.replace(WORK_DIR, FOLDER[system])),
    ok,
    look,
  })
  if (last && trip.end === 'no-image') return say(['тренажёр: образа с номером этой правки в реестре нет, работать не с чем'], false, 'Правка ни при чём: этап стоит раньше сборки или сборка выключена. Так упадёт любая, даже хорошая.')
  if (last && trip.end === 'caught') return say(change.log, false, change.look)
  if (stage === 'prod' && change.id === 'setting') return say(crash('production'), false, 'Та же ошибка, что поймал бы staging, только теперь её видят покупатели. Последняя строка называет причину: нет настройки `DELIVERY_URL`.')
  if (stage === 'approve') return { ...say(PASSED.approve, true, STAGES.approve.does), lines: [`тренажёр: конвейер стоял ${duration(STAGES.approve.seconds)}, пока человек не нажал кнопку`, command, ...PASSED.approve] }
  return say(PASSED[stage], true, STAGES[stage].does)
}
