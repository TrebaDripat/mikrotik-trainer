import { did, doneAt, during, follow, LIMIT, mix, NORM, rightAfter, type Curve } from '../curves'
import type { Incident, World } from '../types'

/** Какая доля ответов досталась версии 1.5.0, которая просит у базы несуществующий столбец. */
const broken: Curve = (t, world) => follow(t, world, (at) => (did(at, world, 'rollback', 'hotfix') ? 0 : 1), { up: 0.4 })
/** База поднимается из копии: сорок минут не отвечает никто. */
const down: Curve = (t, world) => during(t, doneAt(world, 'restore'), 40)

const errors: Curve = (t, world) => {
  if (down(t, world)) return 100
  // Табличка вместо кнопки: падают только те, кто открыл «Мои заказы».
  const share = mix(NORM.errors, did(t, world, 'notice') ? 9 : 35, broken(t, world))
  return Math.max(share, 60 * during(t, doneAt(world, 'restart'), 1))
}

/** Для журналов: заказ прямо сейчас упирается в базу. */
const failing = (t: number, world: World) => broken(t, world) > 0.3 && !down(t, world)
const restarted = (t: number, world: World) => ['rollback', 'restart', 'hotfix'].some((id) => rightAfter(id)(t, world))

export const incident: Incident = {
  id: 'bad-release',
  clock: '14:12',
  alertAt: 5,
  intro: 'Вторник, разгар дня, заказы идут один за другим. Илья написал, что выкатил мелочь, и ушёл обедать.',
  people: 'Каталог открывается как обычно, а после кнопки «Оформить заказ» всплывает «Что-то пошло не так».',
  signals: [
    { id: 'rps', of: 'api', value: (t, world) => NORM.rps * (1 + 0.1 * broken(t, world)) * (down(t, world) ? 0.5 : 1) },
    { id: 'errors', of: 'api', value: errors, limit: LIMIT.errors },
    // Отказ приходит быстрее обычного ответа, поэтому время даже улучшилось.
    { id: 'p50', of: 'api', value: (t, world) => (down(t, world) ? 12 : mix(NORM.p50, 30, broken(t, world))) },
    { id: 'p95', of: 'api', value: (t, world) => (down(t, world) ? 40 : mix(NORM.p95, 170, broken(t, world))), limit: LIMIT.p95 },
    { id: 'cpu', of: 'api', value: (t, world) => (down(t, world) ? 6 : mix(NORM.cpu, 22, broken(t, world))), limit: LIMIT.cpu },
    { id: 'connections', of: 'db', value: (t, world) => (down(t, world) ? 0 : mix(NORM.connections, 20, broken(t, world)) + (did(t, world, 'copies') ? 40 : 0)), limit: LIMIT.connections },
  ],
  logs: [
    { service: 'api', level: 'info', text: '[1] [INFO] Listening at: http://0.0.0.0:8080 (1)', from: 0 },
    { service: 'db', level: 'error', text: '[4121] ERROR:  column orders.delivery_slot does not exist at character 19', from: 1, every: 1, when: failing },
    { service: 'db', level: 'info', text: '[4121] STATEMENT:  SELECT orders.id, orders.delivery_slot FROM orders', from: 1, every: 1, when: failing },
    { service: 'api', level: 'error', text: 'psycopg.errors.UndefinedColumn: column orders.delivery_slot does not exist', from: 1, every: 1, when: failing },
    // Писем о заказах нет, потому что нет заказов.
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[0b1f7c1e-6d1c-4f0e-9c55-2f3f6a1f7a10] succeeded in 0.4120340049994413s: None', from: -29, every: 2, when: (t, world) => broken(t, world) < 0.3 && !down(t, world) },
    { service: 'web', level: 'error', text: '[error] 29#29: *1180 open() "/usr/share/nginx/html/favicon.ico" failed (2: No such file or directory), client: 198.51.100.24, server: shop.example, request: "GET /favicon.ico HTTP/1.1", host: "shop.example"', from: -26, every: 7 },
    { service: 'cache', level: 'info', text: '1:M * 100 changes in 300 seconds. Saving...', from: -28, every: 5 },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -27, every: 5, when: (t, world) => !down(t, world) },
    { service: 'api', level: 'error', text: 'psycopg.OperationalError: connection failed: connection to server at "10.0.0.21", port 5432 failed: Connection refused', from: 0, every: 1, when: (t, world) => down(t, world) === 1 },
    { service: 'api', level: 'info', text: '[1] [INFO] Handling signal: term', from: 0, every: 1, when: restarted },
    { service: 'api', level: 'info', text: '[1] [INFO] Listening at: http://0.0.0.0:8080 (1)', from: 0, every: 1, when: restarted },
  ],
  changes: [
    { before: 0, text: 'Илья выкатил `api` 1.5.0: при заказе можно выбрать время доставки' },
    { before: 52, text: 'Марина поменяла баннер на главной' },
    { before: 187, text: 'На `shop-1` поставили обновления безопасности' },
    { before: 667, text: 'Ночная копия базы прошла без ошибок' },
  ],
  actions: [
    { id: 'restart', label: 'Перезапустить `api`', effect: 'nothing', minutes: 1, says: 'Минуту будет ещё хуже, потом вернутся те же ошибки: из того же образа поднялась та же программа.' },
    { id: 'copies', label: 'Добавить две копии `api`', effect: 'nothing', minutes: 3, says: 'Копии той же версии ошибаются точно так же. Мощности и раньше хватало: процессор занят на 22 %.' },
    { id: 'rollback', label: 'Откатить `api` на 1.4.2', effect: 'fix', minutes: 2, says: 'Ошибки уходят на глазах: прошлая версия не просит у базы ничего нового. Что не так с 1.5.0, теперь можно выяснять спокойно.' },
    { id: 'restore', label: 'Вернуть базу из ночной копии', effect: 'harm', minutes: 1, says: 'Теперь магазин лежит целиком: база поднимается из копии, это минут сорок. Заказы с трёх часов ночи пропадут, а столбца, которого ждёт 1.5.0, в копии тоже нет.' },
    { id: 'hotfix', label: 'Подождать, пока Илья исправит и выкатит 1.5.1', effect: 'fix', minutes: 40, says: 'Помогло, но через сорок минут: найти, исправить, собрать, проверить. Всё это время заказы терялись, а откат занял бы две минуты.' },
    { id: 'notice', label: 'Закрыть оформление табличкой «Чиним, вернёмся в 15:00»', effect: 'relief', minutes: 2, says: 'Ошибок стало меньше: люди видят табличку и не жмут кнопку по пять раз. Заказов по-прежнему нет, но часть покупателей вернётся.' },
  ],
  recovered: (t, world) => did(t, world, 'rollback', 'hotfix') && broken(t, world) < 0.05 && !down(t, world),
  lost: (t, world) => (down(t, world) ? NORM.orders : broken(t, world) < 0.05 ? 0 : broken(t, world) * (did(t, world, 'notice') ? 8 : NORM.orders)),
  cause: {
    ask: 'Каталог работает, а заказ падает. Что случилось?',
    options: [
      { text: 'Серверу не хватает сил на новую версию', why: 'Процессор занят на 22 %, даже меньше обычного. От нехватки сил запросы тормозят, а эти падают мгновенно.' },
      { text: 'База лежит', why: 'База жива и сама объясняет отказ: `column orders.delivery_slot does not exist`. Лежащая база молчит.' },
      { text: 'Версия 1.5.0 просит столбец, которого в базе нет', why: 'Программа пишет `UndefinedColumn`, база повторяет то же своими словами. Код выкатили, а миграцию, которая добавляет столбец, забыли.' },
      { text: 'Покупатели неверно заполняют форму', why: 'На неверную форму сайт отвечает кодом 4xx. А растут 5xx: ошибается сам сервер.' },
    ],
    right: 2,
  },
  prevent: {
    ask: 'Как сделать, чтобы в следующий раз покупатели этого не увидели?',
    options: [
      { text: 'Сначала миграция, потом код, и новая версия сперва на одной копии', why: 'Лишний столбец старой программе не мешает, поэтому его добавляют заранее. А ошибку на одной копии заметят раньше, чем она дойдёт до всех.' },
      { text: 'Выкатывать только по ночам, когда на сайте почти никого', why: 'Ошибка останется той же, только заметят её позже, а чинить будет сонный человек.' },
      { text: 'Поручить выкатку кому-нибудь внимательнее Ильи', why: 'Забыть шаг может каждый. Надёжнее, когда миграцию запускает конвейер, а не память.' },
      { text: 'Держать втрое больше копий `api`', why: 'Все копии одной версии падают на одном и том же месте.' },
    ],
    right: 0,
  },
  debrief: {
    story:
      'В 14:07 выкатили 1.5.0. Она спрашивает удобное время доставки и хранит его в новом столбце `delivery_slot`, а [[migration|миграцию]], которая его добавляет, выполнить забыли. Каталогу этот столбец не нужен, поэтому витрина работала, а каждый заказ упирался в базу и падал. Для отката ничего из этого знать не нужно: хватает того, что ошибки и выкатка начались в одну минуту.',
    path: [
      'Сравни время: ошибки пошли в 14:07, и в 14:07 выкатили новую версию. Для отката этого уже достаточно.',
      'Посмотри, что спокойно: процессор, соединения и время ответа в норме. Значит, дело не в нагрузке.',
      'Прочитай последнюю строку ошибки: `docker logs --tail 20 shop-api-1`. Там `UndefinedColumn` и имя столбца.',
      'Верни прошлый тег образа и сделай пробный заказ.',
    ],
    lesson: 'rollback-db',
  },
}
