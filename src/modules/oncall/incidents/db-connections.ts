import { did, doneAt, during, LIMIT, mix, NORM, rightAfter, rise, type Curve } from '../curves'
import type { Incident } from '../types'

/** Каждая копия api держит наготове двадцать соединений: четыре процесса по пять. Ещё два нужны worker и служебным. */
const PER_COPY = 20
const OTHERS = 2

/** Копий было три, за шесть минут стало девять. */
const copies: Curve = (t, world) => mix(3 + 6 * rise(t, 0, 6) + 6 * rise(t, doneAt(world, 'more'), 2), 3, rise(t, doneAt(world, 'shrink'), 1))
/** Сколько мест база отдаёт обычным программам. */
const places: Curve = (t, world) => (did(t, world, 'raise') ? 197 : LIMIT.connections)
/** Предел соединений база читает только при запуске, поэтому и он стоит двух минут тишины. */
const down: Curve = (t, world) => Math.max(during(t, doneAt(world, 'restart-db'), 2), during(t, doneAt(world, 'raise'), 2))

/** Кому досталось хоть что-то, тот отвечает. Остальные копии отказывают на каждый запрос. */
const errors: Curve = (t, world) => {
  if (down(t, world)) return 100
  const lucky = Math.ceil((places(t, world) - OTHERS) / PER_COPY)
  const refused = (100 * Math.max(0, copies(t, world) - lucky)) / copies(t, world)
  return Math.max(NORM.errors, refused, 60 * during(t, doneAt(world, 'restart-api'), 1))
}
const connections: Curve = (t, world) => (down(t, world) ? 0 : OTHERS + Math.min(copies(t, world) * PER_COPY, places(t, world) - OTHERS))
/** Люди обновляют сломанную страницу, и запросов становится больше. */
const rps: Curve = (t, world) => NORM.rps * (1 + 0.8 * Math.min(0.7, errors(t, world) / 100))

export const incident: Incident = {
  id: 'db-connections',
  clock: '15:40',
  alertAt: 14,
  intro: 'Вторник, вторая половина дня. Вечером Марина отправит большую рассылку, и магазин к ней уже подготовили.',
  people: 'Каждое нажатие — лотерея: каталог есть, корзины нет, через секунду наоборот.',
  signals: [
    { id: 'rps', of: 'api', value: rps },
    { id: 'errors', of: 'api', value: errors, limit: LIMIT.errors },
    // Отказ приходит сразу, ждать никому не приходится: время ответа об этой беде не расскажет.
    { id: 'p95', of: 'api', value: (t, world) => (down(t, world) ? 40 : mix(NORM.p95, 195, errors(t, world) / 100)), limit: LIMIT.p95 },
    { id: 'cpu', of: 'db', value: (t, world) => (NORM.cpu * rps(t, world) * (1 - errors(t, world) / 100)) / NORM.rps, limit: LIMIT.cpu },
    // Соединение - это отдельный процесс в базе, он занимает память, даже когда молчит.
    { id: 'memory', of: 'db', value: (t, world) => 45 + 0.25 * connections(t, world), limit: LIMIT.memory },
    { id: 'connections', of: 'db', value: connections, limit: LIMIT.connections },
  ],
  logs: [
    { service: 'db', level: 'error', text: '[4121] FATAL:  remaining connection slots are reserved for roles with the SUPERUSER attribute', from: 1, every: 1, when: (t, world) => errors(t, world) > LIMIT.errors && !down(t, world) },
    { service: 'api', level: 'error', text: 'psycopg.OperationalError: connection failed: connection to server at "10.0.0.21", port 5432 failed: FATAL:  remaining connection slots are reserved for roles with the SUPERUSER attribute', from: 1, every: 1, when: (t, world) => errors(t, world) > LIMIT.errors && !down(t, world) },
    { service: 'api', level: 'info', text: '[1] [INFO] Listening at: http://0.0.0.0:8080 (1)', from: 1, every: 1, when: (t, world) => t <= 6 || rightAfter('restart-api')(t, world) || rightAfter('more')(t, world) },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -29, every: 5, when: (t, world) => !down(t, world) },
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[c2a7e4d0-19b5-4f6e-8d3a-70e5b8c1f462] succeeded in 0.43922071700012566s: None', from: -28, every: 4, when: (t, world) => !down(t, world) },
    { service: 'cache', level: 'info', text: '1:M * Background saving started by pid 21', from: -27, every: 5 },
    { service: 'web', level: 'error', text: '[error] 29#29: *3310 open() "/usr/share/nginx/html/wp-login.php" failed (2: No such file or directory), client: 198.51.100.77, server: shop.example, request: "GET /wp-login.php HTTP/1.1", host: "shop.example"', from: -24, every: 9 },
    { service: 'db', level: 'info', text: '[1] LOG:  received fast shutdown request', from: 1, every: 1, when: (t, world) => rightAfter('restart-db')(t, world) || rightAfter('raise')(t, world) },
    { service: 'db', level: 'info', text: '[1] LOG:  database system is ready to accept connections', from: 1, every: 1, when: (t, world) => rightAfter('restart-db', 2)(t, world) || rightAfter('raise', 2)(t, world) },
  ],
  changes: [
    { before: 116, text: 'Марина загрузила список адресов для вечерней рассылки' },
    { before: 0, text: 'Копий `api` стало девять вместо трёх: запас к рассылке' },
    { before: 746, text: 'Ночная копия базы прошла без ошибок' },
    { before: 1286, text: 'Илья выкатил `api` 1.4.2' },
  ],
  actions: [
    { id: 'more', label: 'Добавить ещё шесть копий `api`', effect: 'harm', minutes: 3, says: 'Стало хуже: новым копиям соединений не досталось, а `nginx` честно шлёт людей и к ним. Процессор при этом и раньше простаивал.' },
    { id: 'kill', label: 'Закрыть часть сеансов в базе: `pg_terminate_backend`', effect: 'nothing', minutes: 1, says: 'Места освободились на секунду, и их тут же разобрали: каждая копия держит свои двадцать наготове. Желающих столько же, сколько было.' },
    { id: 'raise', label: 'Разрешить базе 200 соединений и перезапустить её', effect: 'relief', minutes: 4, says: 'Две минуты тишины, пока база поднимается, и мест хватит всем. Но каждое соединение — отдельный процесс, и память базы окажется у самой черты.' },
    { id: 'shrink', label: 'Вернуть три копии `api`', effect: 'fix', minutes: 2, says: 'Копий втрое меньше, а магазин ожил. Трём копиям нужно шестьдесят соединений, и хватает всем.' },
    { id: 'restart-db', label: 'Перезапустить базу', effect: 'harm', minutes: 1, says: 'Две минуты не будет работать вообще ничего. А потом те же копии разберут те же места, и кому-то снова не хватит.' },
    { id: 'restart-api', label: 'Перезапустить все копии `api`', effect: 'nothing', minutes: 2, says: 'Соединения разобрали заново, и повезло другим копиям. Тех, кто остался ни с чем, столько же.' },
  ],
  recovered: (t, world) => did(t, world, 'shrink') && errors(t, world) < LIMIT.errors,
  // Страница делает три запроса к api, и упасть достаточно одному.
  lost: (t, world) => NORM.orders * (1 - (1 - Math.max(0, errors(t, world) - NORM.errors) / 100) ** 3),
  cause: {
    ask: 'Процессор свободен, ответы быстрые, а почти половина запросов падает. Отчего?',
    options: [
      { text: 'Копий `api` мало, они не справляются', why: 'Процессор базы занят на пятую часть, очередей нет. Копий не мало, а слишком много.' },
      { text: 'Копий девять, и соединений с базой на всех не хватило', why: 'Мест 97, каждая копия держит двадцать. Четырём досталось сполна, пятой остаток, а последним четырём ничего: на любой запрос они отвечают ошибкой.' },
      { text: 'Порвалась сеть между `api` и базой', why: 'Тогда в журнале стояло бы `Connection refused` или `timed out`. А база отвечает и сама говорит, почему не пускает.' },
      { text: 'На сайт пришло слишком много людей', why: 'Рассылка только вечером. Запросов прибавилось оттого, что люди обновляют сломанную страницу.' },
    ],
    right: 1,
  },
  prevent: {
    ask: 'Копии вечером могут понадобиться. Как добавить их и не уронить базу?',
    options: [
      { text: 'Поставить базе предел в тысячу соединений', why: 'Каждое соединение занимает у базы память, даже когда молчит. Тысяча таких процессов съест её раньше, чем придут люди.' },
      { text: 'Перезапускать базу каждый час, чтобы освободить места', why: 'Соединения разберут за секунды, а каждый час магазин будет лежать по две минуты.' },
      { text: 'Сначала посчитать: копии × соединения меньше предела', why: 'Девять на двадцать — это 180 при 97 местах: беду видно на бумаге. Когда копий правда нужно много, перед базой ставят PgBouncer, он делит немного соединений на всех.' },
      { text: 'Больше никогда не добавлять копии', why: 'Копии спасают, когда занят процессор `api`. Нужен расчёт, а не запрет.' },
    ],
    right: 2,
  },
  debrief: {
    story:
      'К вечерней рассылке подняли девять копий `api` вместо трёх. Каждая при запуске берёт у базы двадцать соединений про запас: вместе вышло 180, а база пускает 97. Пяти копиям соединений хватило, четырём нет, и каждый запрос к ним падал сразу. Страница каталога делает три таких запроса, поэтому целиком она открывалась один раз из шести: ровно как у Марины.',
    path: [
      'Найди линию, которая упёрлась в черту: соединений 97, и дальше она идёт как по линейке.',
      'Посмотри, что свободно: процессор базы почти пустой. Дело не в силе, а в числе мест.',
      'Прочитай журнал базы: `remaining connection slots are reserved`. Мест для обычных программ нет.',
      'Зайди администратором, для него берегут три места, и спроси, кто занял остальные: `SELECT client_addr, count(*) FROM pg_stat_activity GROUP BY client_addr;`.',
      'Сравни с изменениями: копии прибавились в 15:26, и ошибки пошли тогда же.',
    ],
    lesson: 'balancer',
  },
}
