import { did, doneAt, during, follow, LIMIT, mix, NORM, rightAfter, rise, type Curve } from '../curves'
import type { Incident, World } from '../types'

const cured = (t: number, world: World) => did(t, world, 'flag', 'index')

/**
 * Очередь к процессору базы: 0 - её нет, 1 - запрос каталога ждёт десять секунд.
 * Одному нужно полторы секунды процессора, приходит их больше двух в секунду, а ядер четыре.
 */
const jam: Curve = (t, world) => {
  const cancelled = doneAt(world, 'cancel')
  return follow(t, world, (at) => (cured(at, world) || during(at, cancelled, 1) ? 0 : 1), { up: 2.5, down: 0.35, turns: [cancelled + 1] })
}
/** База не отвечает: её перезапустили или переносят на сервер побольше. */
const down: Curve = (t, world) => Math.max(during(t, doneAt(world, 'restart-db'), 2), during(t, doneAt(world, 'bigger'), 2))
/** После перезапуска база четверть часа читает с диска то, что раньше держала в памяти. */
const cold: Curve = (t, world) => during(t, doneAt(world, 'restart-db'), 17) * (1 - rise(t, doneAt(world, 'restart-db') + 2, 15))

const p95: Curve = (t, world) => {
  if (down(t, world)) return 40
  const [calm, worst] = [cured(t, world) ? 175 : 240, did(t, world, 'bigger') ? 1600 : 10_000]
  return mix(calm, worst, jam(t, world)) * (1 + 1.2 * cold(t, world))
}

export const incident: Incident = {
  id: 'slow-query',
  clock: '19:20',
  alertAt: 20,
  intro: 'Вечер буднего дня, людей столько же, сколько вчера. Сегодня никто ничего не выкатывал.',
  people: 'Покупатель открывает каталог, ждёт, решает, что сайт завис, и уходит.',
  signals: [
    { id: 'rps', of: 'api', value: (t, world) => mix(NORM.rps, 37, jam(t, world)) * (down(t, world) ? 0.6 : 1) },
    { id: 'errors', of: 'api', value: (t, world) => (down(t, world) ? 100 : Math.max(mix(NORM.errors, 0.6, jam(t, world)), 8 * cold(t, world), 4 * during(t, doneAt(world, 'cancel'), 1))), limit: LIMIT.errors },
    { id: 'p50', of: 'api', value: (t, world) => (down(t, world) ? 12 : mix(NORM.p50, 60, jam(t, world)) + 250 * cold(t, world)) },
    { id: 'p95', of: 'api', value: p95, limit: LIMIT.p95 },
    { id: 'cpu', of: 'db', value: (t, world) => (down(t, world) ? 2 : mix(cured(t, world) ? 22 : 64, did(t, world, 'bigger') ? 50 : 97, jam(t, world))), limit: LIMIT.cpu },
    { id: 'connections', of: 'db', value: (t, world) => (down(t, world) ? 0 : mix(cured(t, world) ? NORM.connections : 26, did(t, world, 'bigger') ? 30 : 48, jam(t, world)) + (did(t, world, 'copies') ? 40 : 0)), limit: LIMIT.connections },
  ],
  logs: [
    // База пишет долгие запросы, потому что ей велели: log_min_duration_statement = 1000. Для неё это не ошибка.
    { service: 'db', level: 'info', text: '[4121] LOG:  duration: 1504.118 ms  execute <unnamed>: SELECT product_id FROM views WHERE customer_id = $1 ORDER BY viewed_at DESC LIMIT 5', from: -30, every: 4, when: (t) => t < 1 },
    { service: 'db', level: 'info', text: '[4130] LOG:  duration: 9412.337 ms  execute <unnamed>: SELECT product_id FROM views WHERE customer_id = $1 ORDER BY viewed_at DESC LIMIT 5', from: 1, every: 1, when: (t, world) => jam(t, world) > 0.5 && !down(t, world) },
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[8e3f1b57-0a6d-4c92-b7f4-2d9c5a60e183] succeeded in 0.40288539099856280s: None', from: -29, every: 3, when: (t, world) => !down(t, world) },
    { service: 'web', level: 'warning', text: '[warn] 29#29: *8841 an upstream response is buffered to a temporary file /var/cache/nginx/proxy_temp/3/01/0000000013 while reading upstream, client: 203.0.113.41, server: shop.example, request: "GET /api/products HTTP/1.1", upstream: "http://10.0.0.11:8080/api/products", host: "shop.example"', from: -25, every: 6 },
    { service: 'cache', level: 'info', text: '1:M * 100 changes in 300 seconds. Saving...', from: -27, every: 5 },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -28, every: 5, when: (t, world) => !down(t, world) },
    { service: 'db', level: 'error', text: '[4130] ERROR:  canceling statement due to user request', from: 1, every: 1, when: rightAfter('cancel') },
    { service: 'api', level: 'error', text: 'psycopg.errors.QueryCanceled: canceling statement due to user request', from: 1, every: 1, when: rightAfter('cancel') },
    { service: 'db', level: 'info', text: '[1] LOG:  database system is ready to accept connections', from: 1, every: 1, when: (t, world) => rightAfter('restart-db', 2)(t, world) || rightAfter('bigger', 2)(t, world) },
  ],
  changes: [
    { before: 300, text: 'Марина добавила в каталог три кружки' },
    { before: 540, text: 'Поменяли текст письма о заказе' },
    { before: 960, text: 'Ночная копия базы прошла без ошибок' },
  ],
  actions: [
    { id: 'copies', label: 'Добавить две копии `api`', effect: 'nothing', minutes: 3, says: 'Каталогу не легче: `api` и так свободен, все ждут базу. Прибавилось только соединений с ней.' },
    { id: 'flag', label: 'Выключить в каталоге блок «Вы недавно смотрели»', effect: 'fix', minutes: 2, says: 'Каталог сразу полетел: этот блок и ждал базу. Без подсказки покупатели проживут, а причину теперь можно лечить не спеша.' },
    { id: 'cancel', label: 'Отменить самые долгие запросы: `pg_cancel_backend`', effect: 'relief', minutes: 1, says: 'База выдохнула, пару минут каталог будет терпимым. Но покупатели присылают такие же запросы, и очередь наберётся снова.' },
    { id: 'restart-db', label: 'Перезапустить базу', effect: 'harm', minutes: 1, says: 'Магазин лежит две минуты, а потом станет хуже, чем было: база забыла всё, что держала в памяти, и читает с диска.' },
    { id: 'index', label: 'Построить индекс: `CREATE INDEX CONCURRENTLY`', effect: 'fix', minutes: 9, says: 'Запрос занимает миллисекунду вместо полутора секунд: база идёт прямо к нужным строкам. Без слова `CONCURRENTLY` всё это время стояли бы те, кто пишет в таблицу.' },
    { id: 'bigger', label: 'Дать серверу базы вдвое больше процессора', effect: 'relief', minutes: 15, says: 'База перезапускается, а потом будет терпимо: полторы секунды вместо десяти. Счёт вырос, таблица тоже растёт каждый день, и через пару недель всё повторится.' },
  ],
  recovered: (t, world) => cured(t, world) && jam(t, world) < 0.05 && !down(t, world),
  // Каталог ждут долго, но дожидаются: уходит примерно каждый третий.
  lost: (t, world) => {
    if (down(t, world)) return NORM.orders
    const share = jam(t, world) * (0.35 * (did(t, world, 'bigger') ? 0.3 : 1) + 0.3 * cold(t, world))
    return share < 0.02 ? 0 : NORM.orders * share
  },
  cause: {
    ask: 'Сегодня никто ничего не менял. Почему каталог встал именно этим вечером?',
    options: [
      { text: 'Redis перестал отвечать', why: 'Корзина тоже ходит в Redis, и она быстрая.' },
      { text: 'Покупателей сегодня слишком много', why: 'Запросов столько же, сколько вчера в это же время.' },
      { text: 'У Марины медленный интернет', why: 'Тогда у неё тормозил бы весь сайт. А десять секунд видит сам сервер: p95 меряет он.' },
      { text: 'Таблица просмотров выросла, а индекса в ней нет', why: 'Ради пяти строк база перечитывает 4,2 миллиона. Пока таблица была маленькой, никто не замечал, а в вечерний час у базы кончился процессор.' },
    ],
    right: 3,
  },
  prevent: {
    ask: 'Блок проверяли перед выкаткой, и он работал мгновенно. Как поймать такое заранее?',
    options: [
      { text: 'Каждую неделю очищать таблицу просмотров', why: 'Беда станет приходить по расписанию, в конце каждой недели. И подсказки пропадут вместе с ней.' },
      { text: 'Проверять новые запросы на таблице живого размера', why: 'На пустой таблице быстр любой запрос. А на миллионах строк `EXPLAIN (ANALYZE, BUFFERS)` сразу покажет `Seq Scan`: база читает всё подряд.' },
      { text: 'Построить индексы на все столбцы сразу', why: 'Каждый индекс замедляет запись и занимает место. Их строят под те запросы, которые правда бывают.' },
      { text: 'Взять базе вчетверо больше процессора', why: 'Таблица догонит и его. Железо даёт разницу в четыре раза, а индекс здесь — в тысячу.' },
    ],
    right: 1,
  },
  debrief: {
    story:
      'Пять дней назад в каталоге появился блок «Вы недавно смотрели». Ради него база каждый раз читает всю таблицу просмотров: сначала пустую, потом тысячу строк, сегодня уже 4,2 миллиона. Одному такому запросу нужно полторы секунды процессора, а вечером их приходит больше двух в секунду. Четыре ядра кончились, запросы встали в очередь, и почти все десять секунд уходят на ожидание в ней. Корзина берёт несколько строк по индексу, поэтому осталась быстрой.',
    path: [
      'Сравни p50 и p95: половина запросов быстрая, а хвост вырос до десяти секунд. Медленное что-то одно, а не всё.',
      'Посмотри, кто занят: процессор базы у самого потолка.',
      'Прочитай журнал базы. Ошибок в нём нет, зато есть строки `duration`, и все про одну таблицу: `views`.',
      'Поставь перед этим запросом `EXPLAIN`. Ответ `Seq Scan` значит, что база читает таблицу подряд.',
    ],
    lesson: 'percentiles',
  },
}
