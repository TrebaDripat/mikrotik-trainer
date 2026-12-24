import { dayWave, did, doneAt, during, LIMIT, NORM, rightAfter, rise, type Curve } from '../curves'
import type { Incident, World } from '../types'

const clock = '22:40'
const alertAt = 800
const day = dayWave(clock, alertAt)

/** Журнал всех запросов прибавляет 15 МБ в минуту: 0,9 ГБ, или 2,25 % диска, в час. */
const SPEED = 0.015
/** Всё остальное на диске: база, система, образы. Это 61 % от 40 ГБ. */
const OTHER = 24.4

/** Диск по отрезкам между действиями. Журнал растёт, пока есть место и пока его не выключили. */
function disk(t: number, world: World): { used: number; fullFor: number } {
  const size = (at: number) => (did(at, world, 'grow') ? 80 : 40)
  const rest = (at: number) => OTHER - (did(at, world, 'prune') ? 2 : 0) - (did(at, world, 'wal') ? 1 : 0)
  let log = 0
  let fullFor = 0
  if (t > 0 && !did(t, world, 'quiet')) {
    const marks = [0, doneAt(world, 'grow'), doneAt(world, 'prune'), doneAt(world, 'wal')].filter((at) => at <= t).sort((a, b) => a - b)
    marks.forEach((from, index) => {
      const minutes = (marks[index + 1] ?? t) - from
      const room = Math.max(0, size(from) - rest(from) - log)
      fullFor = Math.max(0, minutes - room / SPEED)
      log += Math.min(room, SPEED * minutes)
    })
  }
  // VACUUM FULL пишет рядом вторую копию таблицы, ещё восемь гигабайт, а в конце убирает лишнее.
  const copy = during(t, doneAt(world, 'vacuum'), 5) * 8 * rise(t, doneAt(world, 'vacuum'), 4)
  return { used: Math.min(100, (100 * (rest(t) + log + copy)) / size(t)), fullFor }
}

/** База лежит: десять минут без места она терпит, потом останавливается. Без своих файлов из pg_wal её поднимают из копии. */
const down = (t: number, world: World) => disk(t, world).fullFor > 10 || during(t, doneAt(world, 'wal'), 40) === 1
/** Таблица заказов под замком: за ожидающими встаёт весь магазин. */
const locked = (t: number, world: World) => !down(t, world) && during(t, doneAt(world, 'vacuum'), 5) === 1
/** Места нет: читать база может, а сохранить заказ нет. */
const full = (t: number, world: World) => !down(t, world) && disk(t, world).fullFor > 0

const errors: Curve = (t, world) => (down(t, world) ? 100 : locked(t, world) ? 85 : full(t, world) ? 30 : NORM.errors)

export const incident: Incident = {
  id: 'disk-creep',
  clock,
  alertAt,
  intro: 'Поздний вечер, покупателей всё меньше. Сайт работает, жалоб нет, и очень хочется отложить это до утра.',
  people: 'Покупатели пока ничего не замечают.',
  signals: [
    { id: 'disk', of: 'db', value: (t, world) => disk(t, world).used, limit: LIMIT.disk },
    { id: 'rps', of: 'api', value: (t, world) => NORM.rps * day(t) * (down(t, world) || locked(t, world) ? 0.4 : 1) },
    { id: 'errors', of: 'api', value: errors, limit: LIMIT.errors },
    { id: 'p95', of: 'api', value: (t, world) => (down(t, world) ? 40 : locked(t, world) ? 55_000 : NORM.p95), limit: LIMIT.p95 },
    { id: 'cpu', of: 'db', value: (t, world) => (down(t, world) ? 2 : 6 + 19 * day(t) + (locked(t, world) ? 25 : 0)), limit: LIMIT.cpu },
    { id: 'connections', of: 'db', value: (t, world) => (down(t, world) ? 0 : locked(t, world) ? 66 : NORM.connections), limit: LIMIT.connections },
  ],
  logs: [
    { service: 'db', level: 'info', text: '[4121] LOG:  execute <unnamed>: SELECT id, name, price FROM products WHERE id = $1', from: 1, every: 1, when: (t, world) => !did(t, world, 'quiet') && !down(t, world) },
    { service: 'db', level: 'info', text: '[3977] LOG:  statement: COMMIT', from: 1, every: 1, when: (t, world) => !did(t, world, 'quiet') && !down(t, world) },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -30, every: 5, when: (t, world) => !down(t, world) },
    { service: 'web', level: 'error', text: '[error] 29#29: *2204 open() "/usr/share/nginx/html/favicon.ico" failed (2: No such file or directory), client: 198.51.100.24, server: shop.example, request: "GET /favicon.ico HTTP/1.1", host: "shop.example"', from: -22, every: 11 },
    { service: 'cache', level: 'info', text: '1:M * Background saving terminated with success', from: -28, every: 5 },
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[5d0e2a91-7c44-4b1b-8a6e-91c0f3d2b7e8] succeeded in 0.38170212200020614s: None', from: -29, every: 3, when: (t, world) => errors(t, world) < 1 },
    { service: 'db', level: 'error', text: '[4121] ERROR:  could not extend file "base/16389/16402": No space left on device', from: 1, every: 1, when: (t, world) => full(t, world) },
    { service: 'db', level: 'error', text: '[4121] HINT:  Check free disk space.', from: 1, every: 1, when: (t, world) => full(t, world) },
    { service: 'api', level: 'error', text: 'psycopg.errors.DiskFull: could not extend file "base/16389/16402": No space left on device', from: 1, every: 1, when: (t, world) => full(t, world) },
    { service: 'db', level: 'error', text: '[3977] PANIC:  could not write to file "pg_wal/xlogtemp.3977": No space left on device', from: 1, every: 1, when: (t, world) => disk(t, world).fullFor > 10 && disk(t, world).fullFor <= 11 },
    { service: 'api', level: 'error', text: 'psycopg.OperationalError: connection failed: connection to server at "10.0.0.21", port 5432 failed: Connection refused', from: 1, every: 1, when: down },
    { service: 'db', level: 'info', text: '[1] LOG:  received SIGHUP, reloading configuration files', from: 1, every: 1, when: rightAfter('quiet') },
  ],
  changes: [
    { before: 0, text: 'Илья включил на базе запись всех запросов: искал, кто ходит к ней слишком часто' },
    { before: 40, text: 'Марина загрузила фотографии двенадцати новых кружек' },
    { before: 380, text: 'Ночная копия базы прошла без ошибок' },
    { before: 860, text: 'Выкатили `api` 1.4.2' },
  ],
  actions: [
    { id: 'prune', label: 'Удалить старые образы: `docker image prune -a`', effect: 'relief', minutes: 2, says: 'Вернулось два гигабайта, это ещё два часа с небольшим. Диск растёт с той же скоростью.' },
    { id: 'wal', label: 'Удалить файлы из `pg_wal`: похоже на старые журналы', effect: 'harm', minutes: 1, says: 'База остановилась: это её собственная запись последних изменений, без неё она не поднимается. Сорок минут уйдёт на ночную копию, и заказы за сегодня пропадут.' },
    { id: 'rm', label: 'Удалить раздутый журнал командой `rm`', effect: 'nothing', minutes: 1, says: 'Файла в папке больше нет, а `df` показывает то же самое: его держат открытым и пишут дальше. Место вернётся, только когда файл закроют.' },
    { id: 'quiet', label: 'Выключить запись всех запросов и обнулить журнал: `truncate -s 0`', effect: 'fix', minutes: 4, says: 'Двенадцать с лишним гигабайт вернулись сразу, и линия легла ровно. Останавливать базу не понадобилось: новую настройку она перечитала на ходу.' },
    { id: 'vacuum', label: 'Сжать таблицы: `VACUUM FULL`', effect: 'harm', minutes: 1, says: 'Команда строит рядом вторую копию таблицы, а первую держит под замком. Места ушло ещё больше, заказы ждут у закрытой двери, и за ними встаёт весь магазин.' },
    { id: 'grow', label: 'Увеличить диск с 40 до 80 ГБ', effect: 'relief', minutes: 10, says: 'До края теперь двое суток вместо четырёх часов: ночь можно спать. Но журнал пишется дальше, и утром его всё равно выключать.' },
  ],
  recovered: (t, world) => did(t, world, 'quiet') && errors(t, world) < LIMIT.errors && disk(t, world).used < LIMIT.disk,
  lost: (t, world) => (errors(t, world) > LIMIT.errors ? NORM.orders * day(t) : 0),
  cause: {
    ask: 'Кто забирает место?',
    options: [
      { text: 'Заказов стало намного больше', why: 'За день их набирается тысяч десять, это десяток мегабайт. А ушло двенадцать гигабайт.' },
      { text: 'База записывает в журнал каждый запрос', why: 'В её журнале сплошные `execute` и `statement`, почти гигабайт в час. Началось это в 09:20, когда Илья включил запись всех запросов.' },
      { text: 'Рядом с базой осталась ночная копия', why: 'Копия делается в три часа ночи и уезжает в хранилище. А линия пошла вверх утром, в 09:20.' },
      { text: 'Марина загрузила слишком много фотографий', why: 'Фотографии лежат не на сервере базы. И двенадцать кружек — это мегабайты.' },
    ],
    right: 1,
  },
  prevent: {
    ask: 'Оповещение пришло за четыре часа до беды, и это хорошо. Что сделать, чтобы оно не понадобилось?',
    options: [
      { text: 'Купить диск вдвое больше', why: 'Журнал без предела займёт любой, просто позже.' },
      { text: 'Раз в неделю чистить диск руками', why: 'Этот журнал занял бы весь диск за 17 часов. Недели он не даст.' },
      { text: 'Выключить журналы совсем', why: 'В следующую аварию читать будет нечего.' },
      { text: 'Дать журналам предел: `max-size` и `max-file`', why: 'Старое будет стираться само. Забытая настройка займёт пару сотен мегабайт, а не весь диск.' },
    ],
    right: 3,
  },
  debrief: {
    story:
      'Утром Илья искал, кто слишком часто ходит в базу, и включил запись каждого запроса: `log_statement = all`. Нашёл, обрадовался, а выключить забыл. По умолчанию Docker журнал контейнера не обрезает, и файл рос почти на гигабайт в час. К вечеру он занял двенадцать гигабайт из сорока. Ещё четыре часа, и база не смогла бы сохранить ни одного заказа.',
    path: [
      'Посмотри на форму линии: диск растёт ровно, без скачков. Кто-то пишет не останавливаясь.',
      'Найди самую толстую папку: `sudo du -xh --max-depth=1 /var | sort -h`, потом так же внутри неё.',
      'Дорога приведёт в `/var/lib/docker/containers`, к файлу `*-json.log` на двенадцать гигабайт.',
      'Загляни в его конец: `docker logs --tail 5 shop-db-1`. Там каждый запрос к базе.',
      'Сначала выключи запись, потом обнули файл. В другом порядке он сразу начнёт расти снова.',
    ],
    lesson: 'disk',
  },
}
