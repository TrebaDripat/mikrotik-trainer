import { catalogOpens, orderSaves, pageOpens, patchFile, restartUnit, shopServer, visit, withFiles, text, type Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'

/** Ночью в настройках «навели порядок»: строка с адресом базы закомментирована, служба упала при перезапуске. */
function start(): Machine {
  const before = shopServer()
  const broken = patchFile(before, '/etc/shop/app.env', (body) => body.replace('DATABASE_URL=', '# старое, убрал. DATABASE_URL='))
  const { m } = restartUnit({ ...broken, now: before.now - 47 * 60_000 }, 'shop-api')
  // Покупатели уже натолкнулись на ошибку: в журнале nginx есть следы.
  const visited = [30, 21, 8].reduce((now, minutes) => visit({ ...now, now: before.now - minutes * 60_000 }, { path: '/api/products' }).m, m)
  return withFiles({ ...visited, now: before.now }, { '/home/deploy/notes.txt': text('Сервер магазина shop-1.\nПрограмма: /opt/shop, настройки: /etc/shop/app.env\nСлужбы: nginx, shop-api, shop-worker, postgresql\n', { owner: 'deploy', days: 33 }) })
}

export const work: FixDef<Machine> = {
  id: 'bad-gateway',
  kind: 'fix',
  start,
  known: ['Главная страница открывается, каталог нет.', 'Вечером всё работало, сломалось ночью.', 'Новых версий не выкатывали.'],
  checks: [
    { text: 'Главная страница открывается', ok: pageOpens },
    { text: 'Каталог открывается', ok: catalogOpens },
    { text: 'Заказ сохраняется', ok: orderSaves },
  ],
  careless: (state) => (state.procs.some((proc) => /app\.py/.test(proc.command) && proc.user === 'root') ? 'Программа запущена от `root`: через дыру в ней возьмут весь сервер. Пусть её запускает служба.' : null),
  hints: [
    '502 говорит `nginx`: сам он жив, но тот, кому он отдаёт запрос, не отвечает. Посмотри на службу `shop-api`.',
    'Служба упала. Почему, она написала сама: `journalctl -u shop-api -n 20`. Самая важная строка в ошибке Python последняя.',
    'Программе не хватает переменной `DATABASE_URL`. Она лежит в `/etc/shop/app.env`: открой его через `sudo nano`, верни строку и перезапусти службу.',
  ],
  debrief: {
    cause: 'В `/etc/shop/app.env` закомментировали строку `DATABASE_URL`. Работавшая программа этого не заметила, а после ночного перезапуска упала: без адреса базы она не стартует. `nginx` остался без собеседника и честно отвечал 502.',
    path: [
      '502 значит: `nginx` жив, программа за ним нет. Проверь её: `systemctl status shop-api`.',
      'Прочитай, что она сказала перед смертью: `journalctl -u shop-api -n 20`. Там `KeyError: \'DATABASE_URL\'`.',
      'Найди, откуда служба берёт переменные: `systemctl cat shop-api`, строка `EnvironmentFile`.',
      'Верни строку и перезапусти: `sudo systemctl restart shop-api`.',
    ],
    prevent: 'После правки настроек службу перезапускают сразу и проверяют, что она поднялась. Иначе ошибка выстрелит ночью, когда о правке уже никто не помнит.',
    lesson: 'proxy',
  },
  solution: ['journalctl -u shop-api -n 20', "sudo sed -i 's/^# старое, убрал. DATABASE_URL=/DATABASE_URL=/' /etc/shop/app.env", 'sudo systemctl restart shop-api'],
}
