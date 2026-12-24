import { did, doneAt, during, follow, LIMIT, mix, NORM, rightAfter, rise, type Curve } from '../curves'
import type { Incident, World } from '../types'

/** Запрос занимает 25 мс процессора, ядер четыре: больше 160 в секунду api не ответит, как ни проси. */
const CEILING = 160
/** Столько запросов в секунду пускает ограничение на входе. */
const GATE = 140

/** Приходит к nginx: за пять минут стало вшестеро больше. */
const arrives: Curve = (t) => NORM.rps + 200 * rise(t, 0, 5)
const down: Curve = (t, world) => during(t, doneAt(world, 'restart'), 1)
/** Кэш Redis сбросили: четверть часа за каждой страницей идут в базу, и ответов впятеро меньше. */
const flushed = (t: number, world: World) => during(t, doneAt(world, 'flush'), 15) === 1

/** Без подборки страница дешевле на четверть. */
const cpuCeiling = (t: number, world: World) => (did(t, world, 'light') ? 210 : CEILING)
const ceiling = (t: number, world: World) => cpuCeiling(t, world) * (flushed(t, world) ? 0.2 : 1)
/** Сколько из пришедших хочет попасть в api: каталог из кэша nginx до него не доходит. */
const wanted: Curve = (t, world) => arrives(t, world) * (did(t, world, 'cache') ? 0.28 : 1)
const admitted: Curve = (t, world) => (did(t, world, 'limit') ? Math.min(GATE, wanted(t, world)) : wanted(t, world))
const overloaded = (t: number, world: World) => admitted(t, world) >= ceiling(t, world)

/** Очередь перед api: 0 - её нет, 1 - ждут, пока у nginx не лопнет терпение. Потолка поток достиг на третьей минуте. */
const jam: Curve = (t, world) => follow(t, world, (at) => (overloaded(at, world) && !down(at, world) ? 1 : 0), { up: 1.7, down: 0.4, turns: [3, doneAt(world, 'restart') + 1, doneAt(world, 'flush') + 15] })

const errors: Curve = (t, world) => {
  if (down(t, world)) return 100
  const [all, inside] = [arrives(t, world), admitted(t, world)]
  // Дождаться не успели: терпение кончается не сразу, поэтому ошибки идут следом за очередью.
  const late = Math.max(0, inside - ceiling(t, world)) * jam(t, world)
  // Копий втрое больше, каждая под нагрузкой просит до шестидесяти соединений, а у базы их 97.
  const refused = did(t, world, 'copies') ? 0.3 * inside * jam(t, world) : 0
  const share = (100 * (wanted(t, world) - inside + late + refused)) / all
  return Math.min(100, NORM.errors + share)
}
const p95: Curve = (t, world) => {
  if (down(t, world)) return 40
  const busy = Math.min(1, admitted(t, world) / ceiling(t, world))
  return mix(NORM.p95 * (1 + 1.5 * busy ** 4), did(t, world, 'timeout') ? 110_000 : 55_000, jam(t, world) ** 2)
}

export const incident: Incident = {
  id: 'sale-rush',
  clock: '12:06',
  alertAt: 6,
  intro: 'День большой распродажи. Ровно в полдень Марина отправила письмо о скидках сорока тысячам покупателей.',
  people: 'Страницы грузятся по минуте или не грузятся вовсе. Люди пришли за скидкой и жмут «Обновить».',
  signals: [
    { id: 'rps', of: 'web', value: arrives },
    { id: 'errors', of: 'web', value: errors, limit: LIMIT.errors },
    { id: 'p95', of: 'api', value: p95, limit: 2000 },
    { id: 'cpu', of: 'api', value: (t, world) => (down(t, world) ? 5 : (100 * Math.min(admitted(t, world), ceiling(t, world))) / cpuCeiling(t, world)), limit: LIMIT.cpu },
    { id: 'memory', of: 'api', value: (t, world) => (down(t, world) ? 40 : mix(NORM.memory, 94, jam(t, world))), limit: LIMIT.memory },
    { id: 'connections', of: 'db', value: (t, world) => (down(t, world) ? 2 : did(t, world, 'copies') ? Math.min(LIMIT.connections, mix(62, 186, jam(t, world))) : mix(NORM.connections, 66, jam(t, world))), limit: LIMIT.connections },
  ],
  logs: [
    { service: 'web', level: 'error', text: '[alert] 29#29: 1024 worker_connections are not enough', from: 4, every: 2, when: (t, world) => jam(t, world) > 0.4 },
    { service: 'web', level: 'error', text: '[error] 29#29: *9120 upstream timed out (110: Connection timed out) while reading response header from upstream, client: 198.51.100.24, server: shop.example, request: "GET /api/products HTTP/1.1", upstream: "http://10.0.0.11:8080/api/products", host: "shop.example"', from: 5, every: 1, when: (t, world) => jam(t, world) > 0.6 },
    // Заказов тоже больше: люди пришли покупать.
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[b7f21a68-9c03-4e5d-a14b-d80e3c6f5927] succeeded in 0.4461920330004432s: None', from: -29, every: 1, when: (t) => t > 0 || t % 5 === 0 },
    { service: 'web', level: 'error', text: '[error] 29#29: *9544 limiting requests, excess: 20.480 by zone "api", client: 198.51.100.24, server: shop.example, request: "GET /api/products HTTP/1.1", host: "shop.example"', from: 1, every: 1, when: (t, world) => wanted(t, world) - admitted(t, world) > 1 },
    { service: 'db', level: 'error', text: '[4166] FATAL:  remaining connection slots are reserved for roles with the SUPERUSER attribute', from: 1, every: 1, when: (t, world) => did(t, world, 'copies') && jam(t, world) > 0.5 },
    { service: 'api', level: 'error', text: 'psycopg.OperationalError: connection failed: connection to server at "10.0.0.21", port 5432 failed: FATAL:  remaining connection slots are reserved for roles with the SUPERUSER attribute', from: 1, every: 1, when: (t, world) => did(t, world, 'copies') && jam(t, world) > 0.5 },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -27, every: 5 },
    { service: 'cache', level: 'info', text: '1:M * 100 changes in 300 seconds. Saving...', from: -26, every: 5 },
    { service: 'web', level: 'warning', text: '[warn] 29#29: *8290 an upstream response is buffered to a temporary file /var/cache/nginx/proxy_temp/9/01/0000000019 while reading upstream, client: 203.0.113.18, server: shop.example, request: "GET /api/products HTTP/1.1", upstream: "http://10.0.0.11:8080/api/products", host: "shop.example"', from: -21, every: 7 },
    { service: 'cache', level: 'info', text: '1:M * DB saved on disk', from: 1, when: (t, world) => did(t, world, 'flush') },
    { service: 'api', level: 'info', text: '[1] [INFO] Listening at: http://0.0.0.0:8080 (1)', from: 1, every: 1, when: (t, world) => rightAfter('restart', 1)(t, world) || rightAfter('copies')(t, world) },
  ],
  changes: [
    { before: 0, text: 'Марина отправила письмо о распродаже' },
    { before: 720, text: 'Включили цены со скидкой' },
    { before: 540, text: 'Ночная копия базы прошла без ошибок' },
    { before: 1080, text: 'Илья выкатил `api` 1.4.2' },
  ],
  actions: [
    { id: 'copies', label: 'Поднять ещё две копии `api` на том же сервере', effect: 'harm', minutes: 3, says: 'Процессор у них один на всех, сил не прибавилось. Зато соединений теперь просят втрое больше, и база начала отказывать.' },
    { id: 'limit', label: 'Пускать не больше 140 запросов в секунду, остальным отвечать 503', effect: 'relief', minutes: 1, says: 'Кто вошёл, покупает быстро. Остальные сразу видят отказ, а не минуту смотрят на белую страницу, но их больше трети.' },
    { id: 'flush', label: 'Сбросить кэш, чтобы новые цены увидели все', effect: 'harm', minutes: 1, says: 'Теперь за каждой страницей идут в базу, и встала уже она. В разгар наплыва кэш — последнее, что держит магазин.' },
    { id: 'cache', label: 'Отдавать каталог из кэша `nginx` по 30 секунд', effect: 'fix', minutes: 2, says: 'Почти три четверти запросов теперь отвечает сам `nginx`, а остальное для `api` — меньше половины его сил. Страница, которой полминуты, устроит любого.' },
    { id: 'timeout', label: 'Увеличить таймаут в `nginx` до двух минут', effect: 'nothing', minutes: 2, says: 'Ждут теперь дольше, а быстрее не стало. Две минуты никто не сидит: люди обновляют страницу и встают в очередь ещё раз.' },
    { id: 'light', label: 'Выключить подборку «С этим покупают»', effect: 'relief', minutes: 2, says: 'Каждая страница стала дешевле, и ошибок меньше. Но приходит 240 запросов в секунду, а `api` теперь осиливает 210.' },
    { id: 'restart', label: 'Перезапустить `api`', effect: 'harm', minutes: 1, says: 'Всех, кто ждал, выбросило, и они уже жмут «Обновить». Через три минуты очередь будет такой же.' },
  ],
  recovered: (t, world) => did(t, world, 'cache') && errors(t, world) < LIMIT.errors && jam(t, world) < 0.05,
  // Заказов пришло вшестеро больше. Кто ждёт минуту, часто не дожидается, даже если ответ в конце концов придёт.
  lost: (t, world) => {
    const missed = Math.max(0, errors(t, world) - NORM.errors) / 100
    const share = missed + 0.35 * jam(t, world) * (1 - missed)
    return share < 0.02 ? 0 : (NORM.orders * arrives(t, world) * share) / NORM.rps
  },
  cause: {
    ask: 'Ничего не сломалось, а магазин еле отвечает. Почему?',
    options: [
      { text: 'Магазин атакуют: сами люди так разом не приходят', why: 'Похоже, но нет. Наплыв начался в минуту рассылки, идут на страницы скидок, и заказов стало больше вместе с запросами.' },
      { text: 'Приходит 240 запросов в секунду, а `api` успевает 160', why: 'Лишние восемьдесят в секунду встают в очередь, и она растёт, пока не кончится терпение. У `nginx` оно длится минуту.' },
      { text: 'У `api` кончается память, линия уже у черты', why: 'Память высокая, потому что в ней ждут сотни запросов. Уйдёт очередь, вернётся и она.' },
      { text: 'Не справляется база: её слишком часто спрашивают', why: 'Соединений хватает, и отвечает она быстро. Упёрся процессор `api`: он на ста процентах.' },
    ],
    right: 1,
  },
  prevent: {
    ask: 'Через месяц новая распродажа. Что сделать к ней заранее?',
    options: [
      { text: 'Всегда держать вшестеро больше серверов', why: 'Платить придётся круглый год ради нескольких часов. Мощность добавляют к событию, а потом убирают.' },
      { text: 'Попросить Марину больше не делать рассылок', why: 'Ради такого наплыва рассылку и делали. Магазин должен его пережить, а не избежать.' },
      { text: 'Увеличить все таймауты', why: 'Очередь станет длиннее, а не быстрее.' },
      { text: 'Проверить магазин нагрузкой и оставить каталог в кэше `nginx`', why: 'Проверка покажет потолок, те самые 160 в секунду, до покупателей, а не при них. А кэш на полминуты почти ничего не стоит и снимает большую часть работы.' },
    ],
    right: 3,
  },
  debrief: {
    story:
      'В 12:00 ушла рассылка, и за пять минут запросов стало вшестеро больше. Один запрос занимает 25 мс процессора, ядер четыре, поэтому больше 160 в секунду `api` не отвечает. Остальные встали в очередь, и время ответа росло с каждой минутой. При этом почти все открывали одни и те же страницы скидок. Хватило собирать каждую раз в полминуты и отдавать готовую.',
    path: [
      'Посмотри на запросы: 240 вместо 40, и рост начался ровно в 12:00. Причина снаружи, внутри никто ничего не ломал.',
      'Найди, что упёрлось: процессор `api` на 100 %, а соединения с базой ещё не у черты.',
      'В журнале `nginx` строки `upstream timed out`: `api` не успевает ответить за минуту.',
      'Спроси себя, что открывают чаще всего. Каталог одинаков для всех, значит, его можно отдавать готовым.',
    ],
    lesson: 'incident',
  },
}
