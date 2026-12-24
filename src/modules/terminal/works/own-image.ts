import type { Machine } from '@/core/shell'
import { dockerServer, shopFolder } from '@/core/shell/docker/server'
import { all, saw, type LearnDef } from '@/shared/bench'

const API = 'registry.shop.example/api'
const imageOf = (m: Machine, version: string) => m.docker?.images.find((item) => item.tags.some((tag) => tag.endsWith(`api:${version}`)))

export const work: LearnDef<Machine> = {
  id: 'own-image',
  kind: 'learn',
  intro: 'Илья дописал новую версию программы магазина и положил код в `/opt/shop`. Python на сервере другой, а библиотек, которые ей нужны, нет вовсе. Упакуем всё вместе в образ, и она заработает везде одинаково.',
  start: () => shopFolder(dockerServer()),
  steps: [
    {
      id: 'read',
      ask: 'Прочитай рецепт образа',
      why: '[[dockerfile]] — список действий сверху вниз: что взять за основу, что положить внутрь, что запустить.',
      commands: ['cd /opt/shop', 'ls', 'cat Dockerfile'],
      done: saw('COPY requirements.txt'),
      saw: '`FROM` берёт готовый образ с Python. `COPY requirements.txt` и `RUN pip install` ставят библиотеки, и только потом `COPY . .` кладёт код: порядок здесь не случаен. `USER 10001` не даёт программе работать от `root`, `CMD` говорит, что запустить.',
    },
    {
      id: 'build',
      ask: 'Собери образ',
      why: '`-t` даёт образу имя и версию. Точка в конце — папка, из которой Docker возьмёт файлы: эта. Про точку забывают все.',
      commands: [`docker build -t ${API}:1.4.2 .`],
      done: ({ state }) => imageOf(state, '1.4.2') !== undefined,
      slip: ({ ran }) => (ran.some(({ out }) => out.includes('requires 1 argument')) ? 'Не хватает точки в конце: она говорит, из какой папки брать файлы.' : ran.some(({ out }) => out.includes('failed to read dockerfile')) ? 'В этой папке нет Dockerfile. Перейди в `/opt/shop`.' : null),
      saw: 'В скобках номер шага: `[4/5]`. Справа время, и почти всё ушло на `RUN pip install`: библиотеки пришлось качать. В самом низу образ получил имя.',
    },
    {
      id: 'cache',
      ask: 'Собери ещё раз, ничего не меняя',
      why: 'Каждая строка, которая добавляет файлы, оставляет [[layer|слой]]. Docker помнит готовые слои и проверяет, изменилось ли то, из чего слой сделан.',
      commands: [`docker build -t ${API}:1.4.2 .`],
      done: saw(/CACHED \[4\/5\]/),
      saw: 'У шагов появилось слово `CACHED`: они взяты готовыми, и вся сборка заняла доли секунды.',
    },
    {
      id: 'edit',
      ask: 'Поменяй код и собери версию 1.5.0',
      why: 'Поменяем одну строку в `app.py`, номер версии. Следи, какие шаги пройдут заново, а какие возьмутся из кэша.',
      commands: ["sed -i 's/1.4.2/1.5.0/' app.py", `docker build -t ${API}:1.5.0 .`],
      done: ({ state }) => imageOf(state, '1.5.0')?.files['/app/app.py']?.includes('1.5.0') ?? false,
      slip: ({ state }) => (imageOf(state, '1.5.0') ? 'Образ назван 1.5.0, а внутри старый код. Поменяй `VERSION` в `app.py` и собери ещё раз.' : null),
      saw: 'Библиотеки снова `CACHED`: `requirements.txt` не менялся. Заново прошёл только `COPY . .`. Стой он выше `pip install`, каждая правка кода качала бы библиотеки с нуля: после первого изменённого шага кэш уже не годится.',
    },
    {
      id: 'images',
      ask: 'Посмотри, что получилось',
      why: 'Образы лежат на этом же сервере. Другим серверам их отдают через [[registry|реестр]], но собрать и попробовать можно и так.',
      commands: ['docker images'],
      done: all(saw('api:1.4.2'), saw('api:1.5.0')),
      saw: 'Две версии рядом: старая никуда не делась, и к ней можно вернуться. Общие слои на диске лежат один раз, хотя `DISK USAGE` показывает полный размер у каждой.',
    },
    {
      id: 'forgot',
      ask: 'Запусти новую версию и проверь, жива ли она',
      why: 'Запустим как есть. Сделаем по дороге ошибку, на которой попадаются все, и научимся её узнавать.',
      commands: [`docker run -d --name api -p 8080:8080 ${API}:1.5.0`, 'docker ps', 'docker ps -a'],
      done: saw(/Exited \([1-9]\d*\)/),
      saw: 'Номер напечатан, ошибки нет, а `docker ps` пуст. В списке с `-a` стоит `Exited (1)`: программа стартовала и сразу упала. `docker run -d` об этом не скажет, поэтому после него всегда смотрят `docker ps`.',
    },
    {
      id: 'logs',
      ask: 'Узнай, почему она упала',
      why: 'Контейнер остановлен, но его журнал цел. Ошибку Python читают снизу: последняя строка главная.',
      commands: ['docker logs api'],
      done: saw("KeyError: 'DATABASE_URL'"),
      saw: '`KeyError: \'DATABASE_URL\'`: программа ждёт переменную с адресом базы и не нашла её. Внутри контейнера своё окружение, переменные сервера туда сами не попадают.',
    },
    {
      id: 'env',
      ask: 'Запусти её с настройками',
      why: 'Переменные лежат в файле `.env`. `--env-file` отдаст их программе при запуске. Старый контейнер сначала удали: имя `api` занято им.',
      commands: ['docker rm api', `docker run -d --name api -p 8080:8080 --env-file .env ${API}:1.5.0`, 'curl http://localhost:8080/api/version'],
      done: saw('"version":"1.5.0"'),
      slip: ({ ran }) => (ran.some(({ out }) => out.includes('is already in use')) ? 'Имя `api` держит упавший контейнер. Удали его: `docker rm api`.' : ran.some(({ out }) => out.includes('open .env')) ? 'Файл `.env` лежит в `/opt/shop`: перейди туда.' : null),
      saw: 'Отвечает 1.5.0. Один и тот же образ с другими переменными подойдёт и для репетиции, и для прода: настройки снаружи, программа внутри. Базы на этом сервере пока нет, её поднимем в следующем задании.',
    },
    {
      id: 'secret',
      ask: 'Проверь, что пароль не уехал в образ',
      why: 'Команда `COPY . .` берёт всю папку, а в ней лежит `.env` с паролем. Заглянем в образ: `--rm` удалит контейнер, как только он ответит.',
      commands: [`docker run --rm ${API}:1.5.0 ls -a`, 'cat .dockerignore'],
      done: ({ ran }) => ran.some(({ out }) => out.includes('app.py') && !/(^|\s)\.env(\s|$)/m.test(out) && !out.includes('Dockerfile\n')),
      saw: 'Внутри есть `app.py`, а `.env` нет: его не пустил `.dockerignore`. Образ увидит каждый, у кого есть доступ к реестру, поэтому пароли дают при запуске, а не кладут внутрь.',
    },
  ],
  outro: [
    'Сборка идёт сверху вниз, и первая же изменившаяся строка обнуляет кэш для всех следующих. Редкое ставят выше, частое ниже.',
    'После `docker run -d` сразу `docker ps`. Пусто — смотри `docker ps -a` и `docker logs`.',
    'Настройки и пароли приходят при запуске: `-e` или `--env-file`. В образе их быть не должно.',
  ],
}
