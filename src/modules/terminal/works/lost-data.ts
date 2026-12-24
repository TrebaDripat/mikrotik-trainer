import { catalogOpens, orderSaves, pageOpens, runLine, SHOP, text, visit, withFiles, type Machine } from '@/core/shell'
import { dumpBase } from '@/core/shell/docker/db'
import { composeUp, dockerServer, shopFolder } from '@/core/shell/docker/server'
import { composeYaml } from '@/core/shell/docker/shop-files'
import type { FixDef } from '@/shared/bench'

const HOUR = 3_600_000
/** Обновление, каким его сделал Илья: контейнер базы удалили, а уборка стёрла безымянный том, который остался ничьим. */
const UPDATE = ['cd /opt/shop', 'docker compose pull', 'docker compose down', 'docker system prune -f --volumes', 'docker compose up -d']

function start(): Machine {
  const before = composeUp(shopFolder(dockerServer(), { compose: composeYaml({ volume: false }), days: 40 }), { days: 40, orders: SHOP.orders + 11 })
  const night = before.now - 7.25 * HOUR
  const copies = withFiles(before, {
    '/srv/backups/shop-2027-03-15.sql': text(dumpBase(SHOP.orders - 61, night - 24 * HOUR), { owner: 'deploy', days: 1.3 }),
    '/srv/backups/shop-2027-03-16.sql': text(dumpBase(SHOP.orders, night), { owner: 'deploy', days: 0.3 }),
  })
  const updated = UPDATE.reduce((now, line) => runLine(now, line).state, { ...copies, now: before.now - 3 * HOUR })
  return { ...updated, now: before.now, cwd: '/home/deploy', oldCwd: '/home/deploy', history: UPDATE }
}

const ordersIn = (m: Machine) => Number(/"count":(\d+)/.exec(visit(m, { path: '/api/orders' }).body)?.[1] ?? 0)

export const work: FixDef<Machine> = {
  id: 'lost-data',
  kind: 'fix',
  start,
  known: ['Обновлял Илья, в семь утра. Команды остались в `history`.', 'Магазин открывается, новые заказы принимает.', 'Копию базы снимают каждую ночь, в три часа. Она лежит в `/srv/backups`.', 'Файлы магазина в `/opt/shop`.'],
  checks: [
    { text: 'Главная страница открывается', ok: pageOpens },
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Старые заказы на месте', ok: (m) => ordersIn(m) >= SHOP.orders },
    { text: 'Новый заказ сохраняется', ok: orderSaves },
  ],
  // Настоящая проверка ремонта: обновить магазин ещё раз тем же способом и посмотреть, целы ли заказы.
  careless: (m) => (ordersIn(runLine({ ...m, user: 'deploy', cwd: '/opt/shop' }, 'docker compose down && docker compose up -d').state) < ordersIn(m) ? 'Заказы вернулись, но живут они по-прежнему в контейнере: следующее обновление сотрёт их снова. Дай базе том в `compose.yaml` и примени файл. Порядок такой: сначала том, потом возврат копии.' : null),
  hints: [
    'Контейнер базы удалили и создали новый. Где лежали заказы? Посмотри `docker volume ls` и строки службы `db` в `/opt/shop/compose.yaml`.',
    'У базы нет своего тома, поэтому данные ушли вместе с контейнером. Допиши службе `db` строки `volumes:` и `- db-data:/var/lib/postgresql`, а в самом низу файла объяви том: `volumes:` и `db-data:`. Примени через `docker compose up -d`.',
    'Теперь верни копию: `docker compose exec -T db psql -U shop -d shop < /srv/backups/shop-2027-03-16.sql`. Ключ `-T` нужен, чтобы файл через `<` дошёл до `psql`.',
  ],
  debrief: {
    cause: 'В `compose.yaml` у базы не было тома. Docker дал ей безымянный, и всё работало, пока контейнер не удалили. `docker compose down` оставил этот том ничьим, а `docker system prune --volumes` стёр его как мусор. Новая база создала себя с нуля: пустая и вполне здоровая, поэтому ошибок никто не увидел.',
    path: [
      '`history`: видно `down` и уборку с `--volumes`.',
      '`docker compose logs db`: `PostgreSQL init process complete`. База создавалась заново, старых данных она не нашла.',
      '`docker inspect -f \'{{json .Mounts}}\' shop-db-1`: том есть, но вместо имени длинный набор букв.',
      'Допиши том в `compose.yaml`, набери `docker compose up -d`, и только потом верни копию. В обратном порядке заказы снова легли бы мимо тома.',
      'Проверь, сделав `docker compose down` и `docker compose up -d`: заказы должны пережить и это.',
    ],
    prevent: 'Всё, что жалко потерять, лежит в томе с именем, и имя это видно в `docker volume ls`. Перед обновлением базы снимают копию и хотя бы раз пробуют из неё подняться. Заказы, сделанные между ночной копией и обновлением, уже не вернуть, их поднимают по письмам.',
    lesson: 'volumes',
  },
  solution: ['cd /opt/shop', 'docker volume ls', { write: '/opt/shop/compose.yaml', text: composeYaml() }, 'docker compose up -d', 'docker compose exec -T db psql -U shop -d shop < /srv/backups/shop-2027-03-16.sql', 'curl https://shop.example/api/orders'],
}
