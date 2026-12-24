import { exists, linkTo, restartUnit, shopServer, text, textOf, visit, withFiles, withoutFiles, type Machine } from '@/core/shell'
import { all, saw, type LearnDef } from '@/shared/bench'

const SITE = '/etc/nginx/sites-available/shop'
const LINK = '/etc/nginx/sites-enabled/shop'

/** Заглушка, с которой nginx приходит из пакета. */
const DEFAULT_SITE = `server {
    listen 80 default_server;

    root /var/www/html;
    index index.html;

    server_name _;

    location / {
        try_files $uri $uri/ =404;
    }
}
`
const WELCOME = `<!DOCTYPE html>
<html>
<head>
<title>Welcome to nginx!</title>
</head>
<body>
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and
working. Further configuration is required.</p>
</body>
</html>
`

/** Программа работает внутри на 8080, а nginx только что поставили, и о магазине он не знает. */
function start(): Machine {
  const shop = shopServer()
  const files = withFiles(withoutFiles(shop, SITE, LINK, '/etc/letsencrypt'), {
    '/etc/nginx/sites-available/default': text(DEFAULT_SITE, { days: 2 }),
    '/etc/nginx/sites-enabled/default': linkTo('/etc/nginx/sites-available/default', { days: 2 }),
    '/var/www/html/index.html': text(WELCOME, { days: 2 }),
    '/var/log/nginx/access.log': text('', { mode: 0o640, owner: 'www-data', group: 'adm' }),
  })
  const { m } = restartUnit({ ...files, now: shop.now - 2 * 86_400_000 }, 'nginx')
  const visited = [47, 31, 8].reduce((now, minutes) => visit({ ...now, now: shop.now - minutes * 60_000 }, { scheme: 'http' }).m, m)
  return { ...visited, now: shop.now }
}

const opens = (m: Machine) => visit(m, { scheme: 'http', path: '/api/products' }).status === 200

export const work: LearnDef<Machine> = {
  id: 'nginx-site',
  kind: 'learn',
  intro: 'Программа магазина работает, но покупатели её не видят: она сидит внутри сервера на порту 8080. Адрес в браузере ведёт на порт 80, а там стоит только что установленный `nginx` и показывает заглушку. Поставим его [[reverse-proxy|посредником]].',
  start,
  steps: [
    {
      id: 'inside',
      ask: 'Проверь, жива ли программа и кто слушает порты',
      why: '`localhost` — это сам сервер: так спрашивают программу напрямую, в обход всех. `ss -tlnp` покажет, кто и на каком адресе ждёт гостей.',
      commands: ['curl -sS http://localhost:8080/api/products', 'sudo ss -tlnp'],
      done: all(saw(/Кружка/), saw(/127\.0\.0\.1:8080/)),
      saw: 'Программа отвечает, но слушает `127.0.0.1:8080`: прийти к ней можно только с самого сервера. А `nginx` стоит на `0.0.0.0:80`, туда попадёт любой.',
    },
    {
      id: 'outside',
      ask: 'Открой магазин так, как его открывает покупатель',
      why: 'По имени и без порта: браузер сам идёт на 80. Посмотрим, кто там встречает.',
      commands: ['curl http://shop.example'],
      done: saw(/Welcome to nginx/),
      saw: 'Это заглушка: `nginx` поставили, а о магазине ему никто не сказал. Дверь есть, за дверью пусто.',
    },
    {
      id: 'site',
      ask: 'Опиши магазин в файле сайта',
      why: 'Один сайт — один файл в `sites-available`. Внутри правила: на каком порту ждать, для какого имени, откуда брать страницы и кому отдать всё, что начинается с `/api/`.',
      commands: [`sudo nano ${SITE}`],
      file: {
        path: SITE,
        text: `server {
    listen 80;
    server_name shop.example;

    root /var/www/shop;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
`,
        notes: [
          { line: 2, text: 'Где ждать покупателей.' },
          { line: 3, text: 'Для какого имени этот сайт. На одном сервере их бывает много.' },
          { line: 5, text: 'Готовые страницы и картинки отсюда `nginx` отдаёт сам.' },
          { line: 8, text: 'Всё, что начинается с `/api/`, идёт по особому правилу.' },
          { line: 9, text: 'Отдать запрос программе на 8080 и вернуть её ответ.' },
          { line: 10, text: 'Передать имя магазина. Без этой строки программа увидит `127.0.0.1:8080`.' },
          { line: 11, text: 'Передать адрес покупателя: иначе для программы все придут с самого сервера.' },
        ],
      },
      done: ({ state }) => /proxy_pass\s+http:\/\/(127\.0\.0\.1|localhost):8080/.test(textOf(state, SITE)),
      saw: 'Файл готов, но магазин по-прежнему закрыт. `sites-available` — это полка со всеми сайтами, а читает `nginx` соседнюю папку, `sites-enabled`.',
      slip: ({ state, before }) => (Object.keys(state.disk).some((path) => path !== SITE && !before.disk[path] && /nginx|shop/.test(path)) ? `Файл сохранён в другом месте. Нужен \`${SITE}\`.` : null),
    },
    {
      id: 'link',
      ask: 'Включи сайт: сделай на него ссылку в `sites-enabled`',
      why: 'Ссылка — табличка «настоящий файл лежит там». Уберёшь её, и сайт выключен, а настройки целы. Сначала пишут, на что ссылка, потом, где её поставить.',
      commands: [`sudo ln -s ${SITE} /etc/nginx/sites-enabled/`],
      done: ({ state }) => exists(state, LINK),
      saw: 'Команда промолчала: ссылка стоит. Хочешь её увидеть — `ls -l /etc/nginx/sites-enabled`, там стрелка на настоящий файл. Сам `nginx` пока ничего не заметил: настройки он читает при запуске.',
      slip: ({ state }) => (state.disk[LINK] ? 'Ссылка появилась, но ведёт в никуда. Путь в ней пишут целиком, от корня. Убери её через `sudo rm /etc/nginx/sites-enabled/shop` и сделай заново.' : null),
    },
    {
      id: 'test',
      ask: 'Проверь настройки до того, как их применить',
      why: 'Одна забытая точка с запятой, и `nginx` не запустится вообще. `nginx -t` читает файлы и говорит, всё ли в них верно, а работающий сайт не трогает.',
      commands: ['sudo nginx -t'],
      done: saw('test is successful'),
      saw: '`syntax is ok`, `test is successful`: можно применять. Была бы ошибка, `nginx` назвал бы файл и номер строки.',
      slip: (now) => (saw('[emerg]')(now) ? '`nginx` нашёл ошибку и назвал файл со строкой. Открой его ещё раз и сверь: чаще всего не хватает точки с запятой или скобки, и чаще всего строкой выше.' : null),
    },
    {
      id: 'reload',
      ask: 'Попроси `nginx` перечитать настройки',
      why: '`reload` — не перезапуск: открытые соединения не рвутся, и покупатели ничего не замечают. А если в настройках всё-таки ошибка, `nginx` останется на старых.',
      commands: ['sudo systemctl reload nginx'],
      done: ({ state }) => opens(state),
      saw: 'Снова тишина, и снова это хорошо. Посмотри на картинку: дорога к каталогу теперь идёт через `nginx` до самой базы.',
      slip: (now) => (now.ran.some(({ line }) => /reload|restart/.test(line)) ? 'Настройки применены, а каталога всё нет. Посмотри, что `nginx` прочитал на самом деле: `ls -l /etc/nginx/sites-enabled` и `sudo nginx -t`.' : null),
    },
    {
      id: 'check',
      ask: 'Открой каталог глазами покупателя',
      why: 'Имя магазина, порт по умолчанию, никаких 8080. Именно так придёт человек.',
      commands: ['curl -sS http://shop.example/api/products'],
      done: saw(/Кружка/),
      saw: 'Кружки приехали через порт 80. Программа при этом никуда не переезжала: снаружи её по-прежнему не видно, с ней говорит только `nginx`.',
    },
  ],
  outro: [
    'Наружу смотрит один `nginx`, а программа сидит внутри. Её можно перезапустить или перенести, а адрес у покупателя не изменится.',
    'Порядок не меняется никогда: файл, ссылка, `nginx -t`, `reload`, проверка через `curl`.',
    'Замка в адресной строке пока нет, это обычный `http`. Сертификат ставят следующим шагом, в тот же файл.',
  ],
}
