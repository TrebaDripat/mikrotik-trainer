import { APP_PY, DATABASE_URL, restartUnit, SHOP, shopServer, stopUnit, text, visit, withFiles, type Machine, type Proc, type Unit } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { CATALOG, leftOpen, ORDER } from '../repair'

const { now: old, next } = SHOP.versions
const OLD_APP = `/home/deploy/releases/${old}/app.py`
const PID = 2417
const DAY = 86_400_000

/** Шесть дней назад службу остановили и запустили программу руками «проверить». С тех пор магазин живёт на ней, а порт занят. */
function start(): Machine {
  const shop = shopServer()
  const files = withFiles(shop, {
    [OLD_APP]: text(APP_PY(old), { owner: 'deploy', days: 12 }),
    '/opt/shop/app.py': text(APP_PY(next), { owner: 'shop', days: 16 / 1440 }),
  })
  const since = shop.now - 6 * DAY
  const { m: stopped } = stopUnit({ ...files, now: since }, 'shop-api')
  // Запущенное из окна терминала systemd держит в сеансе того, кто вошёл, а не в службе.
  const running = { version: old, database: DATABASE_URL }
  const session: Unit = { name: 'session-41.scope', enabled: false, active: 'active', sub: 'running', pid: PID, since, restarts: 0, loaded: '[Unit]\nDescription=Session 41 of User deploy\n', running }
  const byHand: Proc = { pid: PID, ppid: 1, user: 'deploy', command: `python3 ${OLD_APP}`, cpu: 0.6, mem: 84, started: since + 90_000, stat: 'S', unit: session.name, ports: [{ proto: 'tcp', ip: '127.0.0.1', port: SHOP.ports.api }], running }
  const { m } = restartUnit({ ...stopped, now: shop.now - 14 * 60_000, nextPid: 5206, procs: [...stopped.procs, byHand], units: { ...stopped.units, [session.name]: session } }, 'shop-api')
  return { ...m, now: shop.now }
}

export const work: FixDef<Machine> = {
  id: 'port-busy',
  kind: 'fix',
  start,
  known: ['Покупатели ничего не замечают: магазин работает.', 'Файлы версии 1.5.0 лежат в `/opt/shop`, как и положено.', 'Код проверен: на ноутбуке 1.5.0 запускается.'],
  checks: [CATALOG, ORDER, { text: `Магазин отвечает версией ${next}`, ok: (m) => visit(m, { path: '/api/version' }).body.includes(next) }],
  careless: (state) => {
    if (state.procs.some((proc) => proc.command.includes(OLD_APP))) return 'Новая версия отвечает, но старая программа всё ещё висит в памяти и держит порт 8080. В следующий раз на неё наткнётся кто-нибудь другой.'
    const owner = state.procs.find((proc) => proc.ports.some(({ port }) => port === SHOP.ports.api))
    if (owner && owner.unit !== 'shop-api.service') return 'Новая версия отвечает, но её снова запустили руками. После перезагрузки она не поднимется, а порт опять окажется занят. Запусти её службой.'
    return leftOpen(state)
  },
  hints: [
    'Служба падает не молча. Что она сказала перед падением, покажет `journalctl -u shop-api -n 20`: читай последнюю строку ошибки.',
    '`Address already in use`: порт 8080 уже кто-то занял. Кто именно, скажет `sudo ss -tlnp`: там есть имя программы и её номер.',
    'Порт держит старая версия, которую когда-то запустили руками. Её путь и хозяина покажет `ps aux | grep app.py`. Останови её по номеру, `kill 2417`, и перезапусти службу: `sudo systemctl restart shop-api`.',
  ],
  debrief: {
    cause: 'Шесть дней назад службу остановили и запустили версию 1.4.2 руками, «на минуту проверить». Она так и осталась работать и держать порт 8080. Служба с 1.5.0 приходит на тот же порт, получает отказ и падает. А покупателям всё это время отвечает старая программа.',
    path: [
      'Служба упала, причина в её журнале: `journalctl -u shop-api -n 20`. Там `Address already in use`.',
      'Чей это порт: `sudo ss -tlnp`, строка с `:8080` и номер `pid`.',
      'Что это за программа: `ps aux | grep app.py`. Путь ведёт не в `/opt/shop`, а в домашнюю папку.',
      'Остановить её: `kill` и номер. Потом `sudo systemctl restart shop-api` и проверить версию: `curl -sS https://shop.example/api/version`.',
    ],
    prevent: 'Программу на сервере запускает только служба. Нужно проверить что-то руками — бери другой порт и закрывай за собой. А после каждой выкатки спрашивай у магазина версию: файл на диске ещё не значит, что работает он.',
    lesson: 'listen',
  },
  solution: ['journalctl -u shop-api -n 20', 'sudo ss -tlnp', `kill ${PID}`, 'sudo systemctl restart shop-api', 'curl -sS https://shop.example/api/version'],
}
