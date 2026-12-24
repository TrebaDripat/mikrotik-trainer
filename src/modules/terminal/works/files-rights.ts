import { APP_PY, exists, SHOP, shopServer, text, visit, withFiles, type Machine } from '@/core/shell'
import { any, saw, tried, type LearnDef } from '@/shared/bench'

const { next } = SHOP.versions
const RELEASE = `/home/deploy/releases/${next}`
const PAGE = '/var/www/shop/sale.html'

const SCRIPT = `#!/bin/bash
set -e
echo "Кладу программу в /opt/shop"
cp app.py /opt/shop/app.py
echo "Кладу страницу акции на сайт"
cp sale.html ${PAGE}
systemctl restart shop-api
echo "Версия ${next} на месте"
`

const SALE = `<!doctype html>
<html lang="ru">
<head><meta charset="utf-8"><title>Акция марта</title></head>
<body><h1>Третья кружка в подарок</h1></body>
</html>
`

/** Файлы новой версии лежат кучей в inbox: скрипт без права запуска, страница акции закрыта от всех, кроме хозяина. */
function start(): Machine {
  const sent = { owner: 'deploy', days: 0.03 }
  return withFiles(shopServer(), {
    '/home/deploy/inbox/app.py': text(APP_PY(next), sent),
    '/home/deploy/inbox/deploy.sh': text(SCRIPT, sent),
    '/home/deploy/inbox/sale.html': text(SALE, { ...sent, mode: 0o600 }),
  })
}

const modeOf = (m: Machine, path: string) => m.disk[path]?.mode ?? 0
/** Писать может кто угодно: так «чинят» через 777. */
const loose = (m: Machine, path: string) => (modeOf(m, path) & 0o002) !== 0
const moved = (m: Machine) => ['app.py', 'deploy.sh', 'sale.html'].every((name) => exists(m, `${RELEASE}/${name}`))

export const work: LearnDef<Machine> = {
  id: 'files-rights',
  kind: 'learn',
  intro: 'Илья прислал файлы версии 1.5.0, и они лежат в `~/inbox` одной кучей: программа, страница акции и скрипт выкатки. Их надо разложить по местам. По дороге сервер откажет трижды, и каждый раз по своей причине.',
  start,
  steps: [
    {
      id: 'look',
      ask: 'Зайди в папку `inbox` и посмотри, что прислали',
      why: '`cd` переходит в папку, `ls -l` показывает её содержимое подробно: права, владельца и размер.',
      commands: ['cd ~/inbox', 'ls -l'],
      done: saw(/^-rw-------.*sale\.html$/m),
      saw: 'Читай строку слева направо: права, владелец, группа, размер, дата, имя. Первый знак `-` значит «файл». За ним три тройки букв: хозяину, группе и всем остальным. Заметь `sale.html`: буквы у него есть только в первой тройке.',
      slip: (now) => (saw('sale.html')(now) ? 'Имена видно, а права нет. Добавь ключ `-l`.' : null),
    },
    {
      id: 'move',
      ask: 'Заведи папку выпуска, перенеси туда файлы и зайди в неё',
      why: 'Каждую версию держат в своей папке: понадобится вернуться, а прошлая лежит рядом нетронутая. `mkdir -p` создаст все недостающие папки по дороге, `mv` перенесёт файлы.',
      commands: [`mkdir -p ~/releases/${next}`, `mv app.py deploy.sh sale.html ~/releases/${next}/`, `cd ~/releases/${next}`],
      done: ({ state }) => moved(state) && state.cwd === RELEASE,
      saw: '`mv` переносит, и на старом месте ничего не остаётся. Нужна копия — берут `cp`. Обе команды молчат, когда всё хорошо. В приглашении теперь `~/releases/1.5.0`: ты внутри папки выпуска.',
      slip: ({ state }) => (moved(state) ? `Файлы на месте. Осталось зайти к ним: \`cd ~/releases/${next}\`.` : null),
    },
    {
      id: 'refused',
      ask: 'Прочитай скрипт выкатки и запусти его',
      why: 'Чужой скрипт сначала читают, потом запускают. Точка с чертой впереди значат «из этой папки»: по одному имени Linux ищет программы в своих местах, а не там, где ты стоишь. Точка с запятой ставит две команды в очередь.',
      commands: ['cat deploy.sh', 'ls -l deploy.sh; ./deploy.sh'],
      done: saw(/deploy\.sh: Permission denied/),
      saw: 'Первый отказ: `Permission denied`, хотя файл твой. Строкой выше его права, `-rw-r--r--`: читать и менять можно, а буквы `x`, «запускать», нет ни у кого. Любой присланный файл поначалу просто текст.',
      slip: (now) => (tried(/\b(ba)?sh\s+\S*deploy\.sh/)(now) ? 'Так скрипт запускает `bash`, и буква `x` ему не нужна. Приём рабочий, но сейчас посмотри на отказ: набери `./deploy.sh`.' : null),
    },
    {
      id: 'allow',
      ask: 'Разреши себе запускать скрипт',
      why: '`chmod` меняет права. `u` — хозяин, `+` — добавить, `x` — запуск. Остальным запускать его незачем, им ничего не добавляем.',
      commands: ['chmod u+x deploy.sh'],
      done: ({ state }) => (modeOf(state, `${RELEASE}/deploy.sh`) & 0o100) !== 0 && !loose(state, `${RELEASE}/deploy.sh`),
      saw: '`chmod` промолчал, значит, получилось. Следующий `ls -l` покажет `-rwxr--r--`, а имя позеленеет: так терминал отмечает то, что можно запустить.',
      slip: ({ state }) => (loose(state, `${RELEASE}/deploy.sh`) ? 'Теперь дописать в скрипт своё может любая программа на сервере, а запускаешь его ты. Убери лишнее: `chmod 744 deploy.sh`.' : null),
    },
    {
      id: 'sudo',
      ask: 'Запусти скрипт снова и разберись со вторым отказом',
      why: 'Он стартует, но споткнётся на первой же копии: папка `/opt/shop` не твоя. Посмотри, чья она, и запусти скрипт от имени главного.',
      commands: ['ls -l deploy.sh && ./deploy.sh', 'ls -ld /opt/shop /var/www/shop', 'sudo ./deploy.sh'],
      done: ({ state }) => state.units['shop-api.service']?.running?.version === next && exists(state, PAGE) && !loose(state, '/opt/shop'),
      saw: 'Второй отказ был уже про чужую папку: `drwxr-xr-x` и хозяин `shop`, значит, писать в неё может он один. `sudo` дал права [[root]] на один запуск. Посмотри на картинку: у api сменилась версия.',
      slip: ({ state }) => (loose(state, '/opt/shop') ? 'Папку с программой открыли на запись всем. Теперь подменить её сможет кто угодно. Верни `sudo chmod 755 /opt/shop`.' : null),
    },
    {
      id: 'forbidden',
      ask: 'Открой страницу акции так, как её откроет покупатель',
      why: 'Страница уже лежит рядом с остальными. Проверим, видно ли её снаружи. Ключ `-I` просит одни заголовки ответа.',
      commands: ['curl -I https://shop.example/sale.html'],
      done: saw(/403 Forbidden/),
      saw: 'Третий отказ, на этот раз покупателю: `403 Forbidden`. Страница нашлась, но показать её не смогли. Читает её не ты и не `root`, а `nginx`, и работает он под своим именем: `www-data`.',
    },
    {
      id: 'open',
      ask: 'Посмотри права страницы и открой её на чтение',
      why: 'У `sale.html` права `-rw-------`: читает только хозяин. Скрипт скопировал их вместе с файлом. Страницам сайта хватает `644`: менять может хозяин, читать все.',
      commands: ['ls -l /var/www/shop', `sudo chmod 644 ${PAGE}`, 'curl -I https://shop.example/sale.html'],
      done: (now) => any(saw(/HTTP\/1\.1 200/), saw('<title>Акция'))(now) && visit(now.state, { path: '/sale.html' }).status === 200 && !loose(now.state, PAGE),
      saw: '`200 OK`: страницу видно. Цифры читаются так: `4` — читать, `2` — менять, вместе `6`. Значит, `644` — «хозяину читать и менять, остальным только читать».',
      slip: ({ state }) => (loose(state, PAGE) ? 'Прочитать страницу теперь может каждый, но и переписать тоже. Для сайта хватает `644`.' : null),
    },
  ],
  outro: [
    '`Permission denied` всегда про троих: кто просит, чей файл и какой буквы не хватает. Два ответа из трёх даёт `ls -l`.',
    'Права добавляют по одному: запуск скрипту, чтение странице. Ключам и паролям хватает `600`.',
    '`chmod 777` тоже убирает ошибку, только вместе с ней снимает замок для всех сразу.',
  ],
}
