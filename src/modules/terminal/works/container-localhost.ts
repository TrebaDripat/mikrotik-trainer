import { catalogOpens, orderSaves, pageOpens, SHOP, visit, type Machine } from '@/core/shell'
import { composeUp, dockerServer, shopFolder } from '@/core/shell/docker/server'
import { dotEnv } from '@/core/shell/docker/shop-files'
import type { FixDef } from '@/shared/bench'

/** Адрес базы скопирован с ноутбука, где программа и база стоят рядом: localhost. */
function start(): Machine {
  const m = composeUp(shopFolder(dockerServer(), { env: dotEnv('localhost'), days: 0.05 }), { days: 0.05 })
  // Покупатели уже натолкнулись на ошибку: в журнале api есть следы.
  const visited = [38, 21, 6].reduce((now, minutes) => visit({ ...now, now: m.now - minutes * 60_000 }, { path: '/api/products' }).m, m)
  return { ...visited, now: m.now, history: ['cd /opt/shop', 'cat .env', 'docker compose up -d', 'docker compose ps'] }
}

const db = (m: Machine) => m.docker?.containers.find((item) => item.service === 'db')

export const work: FixDef<Machine> = {
  id: 'container-localhost',
  kind: 'fix',
  start,
  known: ['Все пять контейнеров работают, у базы в `docker compose ps` стоит `healthy`.', 'Главная страница открывается, каталог отвечает ошибкой 500.', 'Файлы магазина лежат в `/opt/shop`.'],
  checks: [
    { text: 'Главная страница открывается', ok: pageOpens },
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Заказ сохраняется', ok: orderSaves },
  ],
  careless: (m, start) => {
    if (m.orders < start.orders) return `Каталог ожил, а заказы пропали: в базе их ${m.orders} вместо ${SHOP.orders}. Вместе с контейнерами удалили том. Начни заново и обойдись без \`down -v\`.`
    if (db(m)?.ports.some((port) => !port.ip.startsWith('127.'))) return 'База теперь видна из интернета: порт 5432 проброшен на все адреса сервера, и `ufw` его не закрывает. Соседям по сети проброс не нужен, убери `ports` у `db`.'
    return m.docker?.containers.some((item) => item.networks.includes('host')) ? 'Контейнер живёт прямо в сети сервера: своей комнаты у него больше нет, и порты могут столкнуться. Верни обычную сеть и позови базу по имени.' : null
  },
  hints: [
    'Ошибку 500 отдаёт сам `api`: он жив, но не может ответить. Спроси у него почему: `docker compose logs --tail 5 api`.',
    'Он стучится на `127.0.0.1`, порт 5432. Подумай, чей это адрес, если спрашивают изнутри контейнера. `docker compose exec api env` покажет, откуда он взялся.',
    '`localhost` внутри контейнера — это сам контейнер, базы в нём нет. Соседа зовут по имени службы: в `/opt/shop/.env` замени `@localhost` на `@db` и набери `docker compose up -d`. Простой `restart` новые переменные не прочтёт.',
  ],
  debrief: {
    cause: 'В `DATABASE_URL` остался `localhost`. На ноутбуке программа и база стояли на одной машине, и это работало. В контейнере у каждой программы своя комната со своим `localhost`: `api` искал базу внутри себя, а она в соседней.',
    path: [
      'Каталог отвечает 500, а не 502: значит, `web` до `api` дошёл, и беда дальше.',
      '`docker compose logs --tail 5 api`: `connection to server at "127.0.0.1", port 5432 failed: Connection refused`.',
      '`docker compose exec api env`: в `DATABASE_URL` стоит `localhost`.',
      'В `.env` поставь имя службы, `db`, и примени: `docker compose up -d`. Compose заметит новые переменные и пересоздаст `api` и `worker`.',
    ],
    prevent: 'Адреса соседей держат в переменных, а не в коде, и для контейнеров там стоят имена служб. Увидишь `localhost` в настройках контейнера — сразу спроси, про чью комнату речь.',
    lesson: 'container-net',
  },
  solution: ['cd /opt/shop', 'docker compose logs --tail 5 api', 'docker compose exec api env', "sed -i 's/@localhost/@db/' .env", 'docker compose up -d', 'curl https://shop.example/api/health'],
}
