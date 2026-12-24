import { catalogOpens, orderSaves, pageOpens, runLine, SHOP, text, textOf, visit, withFiles, type Machine } from '@/core/shell'
import { composeUp, dockerServer, shopFolder } from '@/core/shell/docker/server'
import { composeYaml } from '@/core/shell/docker/shop-files'
import type { FixDef } from '@/shared/bench'

/** Новая возможность 1.5.0: QR-код в письме о заказе. Библиотеку Илья поставил себе, а в requirements.txt не записал. */
const ROUTES = `import json

import qrcode


def handle(request, db):
    """Каталог и заказы. С версии 1.5.0 в письме о заказе ещё и QR-код."""
    ...
`

function start(): Machine {
  const before = composeUp(shopFolder(dockerServer()))
  const look = { owner: 'deploy' }
  const early: Machine = { ...before, now: before.now - 52 * 60_000, cwd: '/opt/shop' }
  const edited = withFiles(early, {
    '/opt/shop/app.py': text(textOf(early, '/opt/shop/app.py').replace(SHOP.versions.now, SHOP.versions.next), look),
    '/opt/shop/shop/routes.py': text(ROUTES, look),
    '/opt/shop/compose.yaml': text(composeYaml({ version: SHOP.versions.next }), look),
  })
  const { state } = runLine(edited, 'docker compose up -d --build')
  // Прошёл почти час: контейнер всё это время пробовал встать. Обычный docker ps доводит картину до нынешней минуты.
  const now = runLine({ ...state, now: before.now - 4_000 }, 'docker ps').state
  return { ...now, now: before.now, cwd: '/home/deploy', oldCwd: '/home/deploy', history: ['cd /opt/shop', 'docker compose up -d --build', 'docker compose ps'] }
}

const versionNow = (m: Machine) => /"version":"([^"]+)"/.exec(visit(m, { path: '/api/version' }).body)?.[1]

export const work: FixDef<Machine> = {
  id: 'crash-loop',
  kind: 'fix',
  start,
  known: ['Час назад Илья поменял код в `/opt/shop` и поднял новую версию через `docker compose up -d --build`.', 'Сборка прошла без ошибок. На ноутбуке Ильи 1.5.0 работает.', 'Главная страница открывается, каталог нет.'],
  checks: [
    { text: 'Главная страница открывается', ok: pageOpens },
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Заказ сохраняется', ok: orderSaves },
    { text: 'В магазине новая версия, 1.5.0', ok: (m) => versionNow(m) === SHOP.versions.next },
  ],
  careless: (m) => {
    if (!/^import qrcode/m.test(textOf(m, '/opt/shop/shop/routes.py'))) return 'Магазин ожил, потому что из кода пропала новая возможность Ильи. Верни `import qrcode` и дай образу библиотеку, которой ему не хватает.'
    const api = m.docker?.containers.find((item) => item.service === 'api')
    return /^(root|0)?(:|$)/.test(api?.user ?? '') ? 'Программа в контейнере теперь работает от `root`. Для этой поломки права ни при чём: верни в Dockerfile строку `USER 10001`.' : null
  },
  hints: [
    'Контейнер есть, но жив ли он? Посмотри на колонку `STATUS` в `docker ps`: у `shop-api-1` там не `Up`. В узком окне она на второй половине строки.',
    '`Restarting (1)` значит, что программа падает, а Docker поднимает её снова и снова. Почему падает, она пишет сама: `docker logs --tail 6 shop-api-1`. Главная строка последняя.',
    'В образе нет библиотеки `qrcode`: на ноутбуке Ильи она стоит, а в `requirements.txt` её не записали. Допиши строку `qrcode==8.2` и собери заново: `docker compose up -d --build`.',
  ],
  debrief: {
    cause: 'В новой версии появился `import qrcode`. Библиотеку Илья когда-то поставил себе руками и забыл внести в `requirements.txt`. На ноутбуке всё работало, а в образ попало только то, что записано. Программа падала на первой же строке, политика `restart: unless-stopped` поднимала её, и так по кругу.',
    path: [
      '`docker ps`: в `STATUS` у `shop-api-1` стоит `Restarting (1)`. Число в скобках — код выхода, и это не ноль.',
      '`docker logs --tail 6 shop-api-1`: внизу `ModuleNotFoundError: No module named \'qrcode\'`.',
      '`cat /opt/shop/requirements.txt`: такой библиотеки в списке нет.',
      'Допиши её и собери заново: `docker compose up -d --build`. Правки в папке сами в образ не попадают.',
    ],
    prevent: 'Сборка проверяет, что образ собрался, но не что программа в нём запускается. Поэтому конвейер сразу после сборки поднимает контейнер и дёргает `/api/health`. А `docker compose up -d` без `docker compose ps` следом работой не считается.',
    lesson: 'container-why',
  },
  solution: ['docker ps', 'docker logs --tail 6 shop-api-1', 'cd /opt/shop', "echo 'qrcode==8.2' >> requirements.txt", 'docker compose up -d --build', 'docker compose ps'],
}
