import { catalogOpens, isUp, reboot, shopServer, visit, type Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { silentFor } from '../logs'
import { CATALOG, leftOpen, LETTERS, ORDER, PAGE } from '../repair'

const NIGHT = Date.UTC(2027, 2, 16, 3, 12, 0)

/** Службы магазина работали сорок дней, но автозапуск им не включали. Ночью сервер перезагрузили. */
function start(): Machine {
  const shop = shopServer()
  const calm = silentFor(shop, (shop.now - NIGHT) / 60_000)
  const units = Object.fromEntries(Object.entries(calm.units).map(([name, unit]) => [name, name.startsWith('shop-') ? { ...unit, enabled: false } : unit]))
  const morning = reboot({ ...calm, units, now: NIGHT })
  const visited = [192, 150, 97, 71, 44, 28, 13, 3].reduce((m, minutes) => {
    const then = { ...m, now: shop.now - minutes * 60_000 }
    return visit(visit(then).m, { path: '/api/products' }).m
  }, morning)
  return { ...visited, now: shop.now }
}

export const work: FixDef<Machine> = {
  id: 'after-reboot',
  kind: 'fix',
  start,
  known: ['Сервер снова в сети, по SSH пускает.', 'Главная страница открывается, каталог — нет.', 'До этой ночи сервер не перезагружали больше сорока дней.'],
  checks: [
    PAGE,
    CATALOG,
    ORDER,
    LETTERS,
    {
      text: 'Следующую перезагрузку магазин переживёт сам',
      ok: (m) => {
        const later = reboot(m)
        return catalogOpens(later) && isUp(later, 'shop-worker')
      },
    },
  ],
  careless: leftOpen,
  hints: [
    '`nginx` встретил покупателя, а каталог взять не у кого. Посмотри на программу за ним: `systemctl status shop-api`.',
    'Служба не падала: `inactive (dead)` значит, что её просто никто не запускал. Почему, написано в строке `Loaded`: там есть слово про автозапуск. И проверь, одна ли она такая: свои службы лежат в `/etc/systemd/system`.',
    '`disabled` значит «после перезагрузки не поднимать». Включи автозапуск и запусти разом, обе службы магазина: `sudo systemctl enable --now shop-api shop-worker`.',
  ],
  debrief: {
    cause: 'Службы `shop-api` и `shop-worker` когда-то запустили через `start`, а `enable` забыли. Пока сервер не выключали, разницы не было. Ночью его перезагрузили, и `systemd` поднял только то, что стоит в автозапуске: `nginx` и базу.',
    path: [
      'Давно ли сервер работает: `uptime`. Несколько часов вместо сорока дней — значит, была перезагрузка.',
      'Жива ли программа: `systemctl status shop-api`. Там `inactive (dead)` и слово `disabled`.',
      'Одна ли она такая: свои службы лежат в `/etc/systemd/system`. Про обе сразу ответит `systemctl is-enabled shop-api shop-worker`.',
      'Включить и запустить: `sudo systemctl enable --now shop-api shop-worker`.',
    ],
    prevent: 'Новую службу сразу включают через `enable --now`, а потом один раз перезагружают сервер, пока за этим кто-то смотрит. Проверка на пять минут, зато ночью звонить не будут.',
    lesson: 'systemd',
  },
  solution: ['uptime', 'systemctl status shop-api', 'ls /etc/systemd/system', 'systemctl is-enabled shop-api shop-worker', 'sudo systemctl enable --now shop-api shop-worker'],
}
