import { did, doneAt, during, follow, LIMIT, mix, NORM, rightAfter, type Curve } from '../curves'
import type { Incident, World } from '../types'

/** Чужую службу ждут всего три секунды: остальным она больше не мешает, но картой всё равно не заплатить. */
const quick = (t: number, world: World) => did(t, world, 'timeout') && !did(t, world, 'flag')

/**
 * Насколько занят запас соединений api. Оплат две в секунду, каждая держит соединение тридцать секунд:
 * через полминуты заняты все шестьдесят, и дальше ждут уже все.
 */
const jam: Curve = (t, world) => {
  const restarted = doneAt(world, 'restart')
  return follow(t, world, (at) => (did(at, world, 'flag', 'timeout') || during(at, restarted, 0.6) ? 0 : 1), { up: 0.7, down: 0.3, turns: [restarted + 0.6] })
}

const errors: Curve = (t, world) => Math.max(mix(NORM.errors, did(t, world, 'retry') ? 99 : 95, jam(t, world)), quick(t, world) ? 5.4 : 0)

export const incident: Incident = {
  id: 'pay-down',
  clock: '12:34',
  alertAt: 12,
  intro: 'Полдень, час самых частых покупок. Сегодня ничего не выкатывали.',
  people: 'Сначала крутилось колёсико на оплате, а теперь и каталог висит по полминуты.',
  signals: [
    { id: 'rps', of: 'api', value: (t, world) => mix(NORM.rps, did(t, world, 'retry') ? 2 : 5, jam(t, world)) },
    { id: 'errors', of: 'api', value: errors, limit: LIMIT.errors },
    { id: 'p50', of: 'api', value: (t, world) => mix(NORM.p50, did(t, world, 'retry') ? 52_000 : 30_000, jam(t, world)) },
    // Дольше минуты не ждёт никто: столько терпит nginx.
    { id: 'p95', of: 'api', value: (t, world) => Math.max(mix(NORM.p95, 55_000, jam(t, world)), quick(t, world) ? 3100 : 0), limit: LIMIT.p95 },
    { id: 'cpu', of: 'api', value: (t, world) => mix(NORM.cpu, 5, jam(t, world)), limit: LIMIT.cpu },
    { id: 'connections', of: 'db', value: (t, world) => mix(quick(t, world) ? 28 : NORM.connections, did(t, world, 'copies') ? LIMIT.connections : 66, jam(t, world)), limit: LIMIT.connections },
  ],
  logs: [
    { service: 'api', level: 'error', text: "requests.exceptions.ReadTimeout: HTTPSConnectionPool(host='pay.example', port=443): Read timed out. (read timeout=30)", from: 1, every: 1, when: (t, world) => jam(t, world) > 0.4 },
    { service: 'api', level: 'error', text: 'sqlalchemy.exc.TimeoutError: QueuePool limit of size 5 overflow 10 reached, connection timed out, timeout 30.00 (Background on this error at: https://sqlalche.me/e/20/3o7r)', from: 1, every: 1, when: (t, world) => jam(t, world) > 0.7 },
    { service: 'web', level: 'error', text: '[error] 29#29: *9120 upstream timed out (110: Connection timed out) while reading response header from upstream, client: 198.51.100.24, server: shop.example, request: "GET /api/products HTTP/1.1", upstream: "http://10.0.0.11:8080/api/products", host: "shop.example"', from: 1, every: 1, when: (t, world) => jam(t, world) > 0.9 },
    { service: 'api', level: 'error', text: "requests.exceptions.ReadTimeout: HTTPSConnectionPool(host='pay.example', port=443): Read timed out. (read timeout=3)", from: 1, every: 1, when: quick },
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[a91c7d05-3b8e-4f12-8d60-5c4e2b7f9a31] succeeded in 0.41760192999936407s: None', from: -29, every: 3, when: (t, world) => jam(t, world) < 0.3 },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -28, every: 5 },
    { service: 'cache', level: 'info', text: '1:M * Background saving started by pid 21', from: -26, every: 5 },
    { service: 'web', level: 'error', text: '[error] 29#29: *8703 open() "/usr/share/nginx/html/favicon.ico" failed (2: No such file or directory), client: 203.0.113.41, server: shop.example, request: "GET /favicon.ico HTTP/1.1", host: "shop.example"', from: -23, every: 8 },
    { service: 'db', level: 'error', text: '[4166] FATAL:  remaining connection slots are reserved for roles with the SUPERUSER attribute', from: 1, every: 1, when: (t, world) => did(t, world, 'copies') && jam(t, world) > 0.9 },
    { service: 'api', level: 'info', text: '[1] [INFO] Listening at: http://0.0.0.0:8080 (1)', from: 1, every: 1, when: (t, world) => rightAfter('restart')(t, world) || rightAfter('copies')(t, world) },
  ],
  changes: [
    { before: 37, text: 'Обновили текст страницы «Доставка»' },
    { before: 142, text: 'Марина включила скидку 5 % за оплату картой' },
    { before: 562, text: 'Ночная копия базы прошла без ошибок' },
    { before: 1042, text: 'Илья выкатил `api` 1.4.2' },
  ],
  actions: [
    { id: 'restart', label: 'Перезапустить `api`', effect: 'nothing', minutes: 1, says: 'Полминуты всё летает, потом магазин встаёт снова. Служба оплаты как молчала, так и молчит, и ждать её собирается новая очередь.' },
    { id: 'timeout', label: 'Ждать службу оплаты 3 секунды вместо 30', effect: 'relief', minutes: 10, says: 'Каталог и корзина ожили: зависшая оплата больше не держит остальных. Но картой по-прежнему не заплатить, и заказы уходят.' },
    { id: 'copies', label: 'Добавить две копии `api`', effect: 'harm', minutes: 3, says: 'Новые копии встали за те же полминуты и забрали последние места в базе. Теперь к ней не пробиться даже `worker`.' },
    { id: 'call', label: 'Написать в службу оплаты и ждать ответа', effect: 'nothing', minutes: 5, says: 'Ответили: «Знаем, чиним, срок — пара часов». Знать это полезно, но магазин лежит сейчас.' },
    { id: 'flag', label: 'Выключить оплату картой, оставить оплату при получении', effect: 'fix', minutes: 1, says: 'Магазин ожил за минуту: к чужой службе больше никто не ходит. Кому-то нужна именно карта, но остальные покупают.' },
    { id: 'retry', label: 'Повторять каждую оплату до трёх раз', effect: 'harm', minutes: 5, says: 'Каждый покупатель держит место втрое дольше, и магазин встал совсем. А когда служба оживёт, с кого-то спишут деньги дважды.' },
  ],
  recovered: (t, world) => did(t, world, 'flag') && jam(t, world) < 0.01,
  // Картой платят трое из четырёх.
  lost: (t, world) => NORM.orders * Math.max(jam(t, world) < 0.01 ? 0 : jam(t, world), quick(t, world) ? 0.75 : 0),
  cause: {
    ask: 'Сломалась чужая служба оплаты. Почему лёг весь магазин?',
    options: [
      { text: 'Кончился процессор: покупателей слишком много', why: 'Он занят на 5 %: `api` ничего не считает, он ждёт.' },
      { text: 'База не выдержала: к ней пошло слишком много запросов', why: 'Нагрузки на неё нет. Соединений занято 66, но почти все просто держат и ничего не спрашивают.' },
      { text: 'Каждая оплата полминуты держит соединение, и другим не осталось', why: 'Две оплаты в секунду по тридцать секунд — это шестьдесят занятых мест, весь запас `api`. Дальше каталог ждёт места наравне с оплатой.' },
      { text: 'Сайт атакуют', why: 'При атаке запросов больше, а их стало в восемь раз меньше.' },
    ],
    right: 2,
  },
  prevent: {
    ask: 'Чужие службы будут падать и дальше. Как сделать, чтобы магазин это переживал?',
    options: [
      { text: 'Втрое увеличить запас соединений', why: 'Он кончится не за полминуты, а за полторы. И упрётся в предел самой базы.' },
      { text: 'Ждать недолго, а после пары отказов подряд перестать спрашивать', why: 'С таймаутом в три секунды занято было бы шесть мест из шестидесяти. А предохранитель сам выключает то, что не отвечает, и сам пробует снова.' },
      { text: 'Найти службу оплаты, которая не падает', why: 'Такой нет. Беда не в том, что она упала, а в том, что магазин упал вместе с ней.' },
      { text: 'Держать больше копий `api`', why: 'Каждая копия точно так же встанет и будет ждать.' },
    ],
    right: 1,
  },
  debrief: {
    story:
      'В 12:22 перестала отвечать чужая служба оплаты. Магазин готов был ждать её тридцать секунд, и всё это время каждый покупатель держал соединение с базой. Оплат две в секунду, значит, через полминуты заняты все шестьдесят. После этого ждали уже все: каталог, корзина, «Мои заказы». Процессор при этом простаивал, и это главная примета: магазин не работал, а стоял в очереди.',
    path: [
      'Поставь рядом два графика: время ответа взлетело до минуты, а процессор упал до 5 %. Никто не работает, все ждут.',
      'Узнай, кого ждут: в журнале `api` строка `ReadTimeout` и чужое имя `pay.example`.',
      'Рядом вторая примета, `QueuePool limit`: соединения кончились, и встали те, кому оплата не нужна.',
      'Если магазин пишет [[trace|трассы]], открой любой долгий запрос оплаты. Почти всё его время займёт один шаг, чужой.',
    ],
    lesson: 'three-eyes',
  },
}
