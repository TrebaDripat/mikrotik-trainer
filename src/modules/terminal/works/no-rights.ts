import { APP_PY, restartUnit, SHOP, shopServer, text, textOf, visit, withFiles, type Machine } from '@/core/shell'
import type { FixDef } from '@/shared/bench'
import { silentFor } from '../logs'
import { CATALOG, leftOpen, LETTERS, ORDER, PAGE } from '../repair'

const { now: old, next } = SHOP.versions
const AGO = 9

/** Файлы залили под root, и достались они только ему: ни программа, ни nginx прочитать их не могут. */
function start(): Machine {
  const shop = silentFor(shopServer(), AGO)
  const upload = (path: string, body = textOf(shop, path).replaceAll(old, next)) => ({ [path]: text(body, { mode: 0o600, days: (AGO + 1) / 1440 }) })
  const files = withFiles(shop, {
    ...upload('/opt/shop/app.py', APP_PY(next)),
    ...upload('/opt/shop/worker.py'),
    ...upload('/opt/shop/requirements.txt'),
    ...upload('/var/www/shop/index.html'),
    ...upload('/var/www/shop/shop.js'),
  })
  const down = ['shop-api', 'shop-worker'].reduce((m, name) => restartUnit(m, name).m, { ...files, now: shop.now - AGO * 60_000 })
  const visited = [7, 4, 2].reduce((m, minutes) => {
    const then = { ...m, now: shop.now - minutes * 60_000 }
    return visit(visit(then).m, { path: '/api/products' }).m
  }, down)
  return { ...visited, now: shop.now }
}

export const work: FixDef<Machine> = {
  id: 'no-rights',
  kind: 'fix',
  start,
  known: ['Главная отвечает `403 Forbidden`, каталог — `502 Bad Gateway`.', 'До выкатки всё работало, после неё сломалось сразу.', 'Файлы на месте, ни один не потерялся.'],
  checks: [PAGE, CATALOG, ORDER, LETTERS],
  careless: leftOpen,
  hints: [
    'Два разных ответа, 403 и 502, а начались в одну минуту: ищи общую причину. Что говорит программа, покажет `journalctl -u shop-api -n 20`.',
    '`Permission denied`: программа не может открыть собственный файл. Посмотри, чьи теперь файлы и что с ними можно делать: `ls -l /opt/shop /var/www/shop`.',
    'Всё принадлежит `root`, и читает только он. Верни программу хозяину: `sudo chown -R shop:shop /opt/shop`. Страницы открой на чтение: `sudo chmod 644 /var/www/shop/*`. Потом перезапусти обе службы: `sudo systemctl restart shop-api shop-worker`.',
  ],
  debrief: {
    cause: 'Файлы заливали под `root`, и на сервере они получили хозяина `root` и права `600`: читать может только он. Программа магазина работает под именем `shop`, а `nginx` под именем `www-data`. Обоим сервер ответил `Permission denied`, и покупатель увидел 502 и 403.',
    path: [
      'Сломалось сразу после выкатки, значит, смотрим на то, что привезли.',
      'Что сказала программа: `journalctl -u shop-api -n 20`. Там `Permission denied` и имя файла.',
      'Чей файл и какие права: `ls -l /opt/shop /var/www/shop`. Под каким именем работает служба: `systemctl cat shop-api`, строка `User`.',
      'Вернуть хозяина через `chown`, открыть страницы на чтение, перезапустить обе службы. О второй легко забыть: без неё не уходят письма.',
    ],
    prevent: 'Пусть файлы раскладывает скрипт: он каждый раз ставит одного и того же хозяина и одни и те же права. А после выкатки открывают магазин, не дожидаясь звонка.',
    lesson: 'rights',
  },
  solution: ['journalctl -u shop-api -n 20', 'ls -l /opt/shop /var/www/shop', 'sudo chown -R shop:shop /opt/shop', 'sudo chmod 644 /var/www/shop/*', 'sudo systemctl restart shop-api shop-worker'],
}
