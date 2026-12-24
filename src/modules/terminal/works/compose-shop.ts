import type { Machine } from '@/core/shell'
import { shopCompose } from '@/core/shell/docker/server'
import { all, saw, type LearnDef } from '@/shared/bench'

const alive = (m: Machine) => m.docker?.containers.filter((item) => item.project === 'shop' && item.state === 'running').length ?? 0

export const work: LearnDef<Machine> = {
  id: 'compose-shop',
  kind: 'learn',
  intro: 'В магазине пять программ: `web`, `api`, `worker`, база и кэш. Поднимать их пятью длинными `docker run` в верном порядке — работа для записки на стене. Вся записка уже лежит в одном файле.',
  start: () => shopCompose(),
  steps: [
    {
      id: 'read',
      ask: 'Прочитай `compose.yaml`',
      why: 'Это и есть записка: какие контейнеры нужны, из каких образов, с какими портами и данными. [[compose]] ищет этот файл в папке, где ты стоишь.',
      commands: ['cd /opt/shop', 'cat compose.yaml'],
      done: saw('db-data:/var/lib/postgresql'),
      saw: 'Пять служб под словом `services`. Порты наружу открыты только у `web`. `depends_on` задаёт порядок: `api` ждёт, пока база станет здорова. А строка `db-data:/var/lib/postgresql` выносит данные базы в [[volume|том]].',
    },
    {
      id: 'up',
      ask: 'Подними магазин',
      why: 'Одна команда скачает образы, создаст сеть и том, запустит контейнеры по порядку. `-d` оставит всё в фоне. В жизни это секунд двадцать, здесь ответ придёт сразу.',
      commands: ['docker compose up -d'],
      done: ({ state }) => alive(state) === 5,
      slip: ({ ran }) => (ran.some(({ out }) => out.includes('no configuration file provided')) ? 'Compose не нашёл файл. Он лежит в `/opt/shop`: перейди туда.' : ran.some(({ out }) => out.includes('без -d Compose')) ? 'Без `-d` магазин погас вместе с Ctrl+C. Набери ещё раз с `-d`.' : ran.some(({ line }) => line.includes('docker-compose')) ? 'Пиши через пробел: `docker compose`. Программу с дефисом давно не обновляют.' : null),
      saw: 'У базы написано `Healthy`, у остальных `Started`: её здоровья ждали, прежде чем пустить `api` и `worker`. Имена сложились сами: проект `shop` по имени папки, служба и номер.',
    },
    {
      id: 'ps',
      ask: 'Проверь, что поднялось',
      why: '`docker compose ps` показывает только этот проект. Смотри на две колонки: `STATUS` и `PORTS`. В узком окне строка переносится, и обе окажутся на второй половине.',
      commands: ['docker compose ps'],
      done: saw(/shop-web-1[\s\S]*443->443/),
      saw: 'Стрелка есть только у `web`: наружу смотрит он один. У базы `5432/tcp` без стрелки значит, что порт известен, но не проброшен, и из интернета до неё не достучаться. Так и надо.',
    },
    {
      id: 'order',
      ask: 'Сделай покупку',
      why: 'Проверим весь путь: `web` принимает запрос, отдаёт его `api`, тот пишет заказ в базу.',
      commands: ['curl https://shop.example/api/health', 'curl -X POST https://shop.example/api/orders'],
      done: saw('"status":"created"'),
      saw: 'Заказ записан. `api` нашёл базу по имени `db`: в одной сети контейнеры зовут друг друга именами служб. Адреса у них меняются при каждом пересоздании, а имена нет.',
    },
    {
      id: 'logs',
      ask: 'Посмотри, что пишут все сразу',
      why: 'Когда программ пять, удобно читать их журналы вместе. `--tail 3` возьмёт у каждой последние три строки.',
      commands: ['docker compose logs --tail 3'],
      done: saw(/web-1\s+\| .*POST \/api\/orders/),
      saw: 'Слева имя службы, справа её строка. У `web` виден твой заказ и ответ `201`. Нужна одна служба — допиши имя: `docker compose logs api`.',
    },
    {
      id: 'down',
      ask: 'Погаси магазин и посмотри, что осталось',
      why: '`down` удаляет контейнеры и сеть. Именно удаляет, а не останавливает. Заказ был в базе, а база жила в контейнере.',
      commands: ['docker compose down', 'docker volume ls'],
      done: all<Machine>(({ state }) => alive(state) === 0 && !state.docker?.containers.some((item) => item.project === 'shop'), saw('shop_db-data')),
      saw: 'Контейнеров нет, том `shop_db-data` цел. Длинный набор букв рядом — безымянный том кэша: место образ попросил, а имени никто не дал. Осторожно с `docker compose down -v`: этот ключ стирает и тома вместе с заказами, вернуть их нельзя.',
    },
    {
      id: 'again',
      ask: 'Подними снова и найди свой заказ',
      why: 'Контейнер базы будет новым, а папку с данными возьмёт из старого тома.',
      commands: ['docker compose up -d', 'curl https://shop.example/api/orders'],
      done: all<Machine>(({ state }) => alive(state) === 5, saw(/"count":[1-9]/)),
      slip: ({ ran }) => (ran.some(({ out }) => /"count":0/.test(out)) ? 'Заказов ноль: похоже, вместе с контейнерами удалили том. Сделай новый заказ через `curl -X POST` и пройди `down` ещё раз, без `-v`.' : null),
      saw: 'Заказ на месте. Так магазин и обновляют: контейнеры выбрасывают без жалости, потому что в них нет ничего незаменимого.',
    },
    {
      id: 'psql',
      ask: 'Спроси у самой базы',
      why: '`docker compose exec` выполняет команду внутри службы. Клиент `psql` ставить не нужно: он уже есть в образе базы.',
      commands: ['docker compose exec db psql -U shop -d shop -c "SELECT count(*) FROM orders;"'],
      done: saw(/count\s+-+\s+[1-9]/),
      saw: 'База говорит то же, что и магазин. На работе так заглядывают в данные, не открывая порт 5432 наружу.',
    },
  ],
  outro: [
    'Весь магазин описан в одном файле: его читают, правят и хранят в Git вместе с кодом.',
    'Поменялся файл или образ — набери `docker compose up -d` ещё раз: Compose пересоздаст только то, что изменилось.',
    'Контейнеры одноразовые, данные нет. Всё, что жалко, лежит в томе с именем.',
    '`down` безопасен, `down -v` стирает данные.',
  ],
}
