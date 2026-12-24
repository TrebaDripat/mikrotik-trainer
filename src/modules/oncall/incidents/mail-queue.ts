import { did, doneAt, LIMIT, NORM, pile, rightAfter, type Curve } from '../curves'
import type { Incident, World } from '../types'

/** Почта закрывает вход на час, если с неверным паролем стучатся слишком часто. */
const lockedUntil = (world: World) => (doneAt(world, 'flood') <= doneAt(world, 'password') ? doneAt(world, 'flood') + 60 : -Infinity)
/** Минута, с которой почта снова принимает письма. */
const openAt = (world: World) => Math.max(doneAt(world, 'password'), lockedUntil(world))
const mailWorks = (t: number, world: World) => t < 0 || t >= openAt(world)

/** Каждую минуту в очередь встаёт двенадцать писем, столько же, сколько заказов. Здоровый worker отдаёт шестьдесят. */
const queue: Curve = (t, world) => {
  const arrives = (at: number) => (did(at, world, 'sync') ? 0 : NORM.orders)
  const leaves = (at: number) => (mailWorks(at, world) ? 60 : did(at, world, 'backup') ? 10 : 0)
  return pile(t, world, (at) => arrives(at) - leaves(at), { start: 3, low: 3, turns: [openAt(world)] })
}
/** Заказ ждёт почту и падает вместе с ней. */
const orderWaitsMail = (t: number, world: World) => did(t, world, 'sync') && !mailWorks(t, world)

export const incident: Incident = {
  id: 'mail-queue',
  clock: '15:00',
  alertAt: 120,
  intro: 'Вторник, три часа дня. Графики магазина спокойные, заказы идут, ошибок нет.',
  people: 'Заказ оформлен, деньги списаны, а в почте пусто. Кто-то на всякий случай уже заказал второй раз.',
  signals: [
    { id: 'rps', of: 'api', value: () => NORM.rps },
    // Заказов двенадцать из 2400 запросов в минуту, но каждый жмёт «Оформить» по три раза.
    { id: 'errors', of: 'api', value: (t, world) => (orderWaitsMail(t, world) ? 1.6 : NORM.errors), limit: LIMIT.errors },
    { id: 'p95', of: 'api', value: () => NORM.p95, limit: LIMIT.p95 },
    { id: 'connections', of: 'db', value: () => NORM.connections, limit: LIMIT.connections },
    { id: 'cpu', of: 'worker', value: (t, world) => (mailWorks(t, world) ? (queue(t, world) > 10 ? 18 : 8) : did(t, world, 'flood') ? 58 : 6), limit: LIMIT.cpu },
    { id: 'queue', of: 'worker', value: queue, limit: LIMIT.queue },
  ],
  logs: [
    { service: 'worker', level: 'error', text: "[ERROR/ForkPoolWorker-1] Task shop.tasks.send_order_email[0b1f7c1e-6d1c-4f0e-9c55-2f3f6a1f7a10] raised unexpected: SMTPAuthenticationError(535, b'5.7.8 Error: authentication failed')", from: 0, every: 1, when: (t, world) => !mailWorks(t, world) && t < doneAt(world, 'flood') + 1 },
    { service: 'worker', level: 'error', text: "smtplib.SMTPAuthenticationError: (535, b'5.7.8 Error: authentication failed')", from: 0, every: 1, when: (t, world) => !mailWorks(t, world) && t < doneAt(world, 'flood') + 1 },
    { service: 'worker', level: 'error', text: "[ERROR/ForkPoolWorker-7] Task shop.tasks.send_order_email[6c2e9f40-8b17-4d5a-a3e8-1f7d0c94b526] raised unexpected: SMTPServerDisconnected('Connection unexpectedly closed')", from: 0, every: 1, when: (t, world) => !mailWorks(t, world) && t >= doneAt(world, 'flood') + 1 },
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[3d7a0e52-f6c4-4b98-9e21-8a5b4c1d7f60] succeeded in 0.4021133449996341s: None', from: -47, every: 1, when: (t, world) => mailWorks(t, world) && (t >= 0 || t % 3 === 0) },
    { service: 'web', level: 'warning', text: '[warn] 29#29: *5512 an upstream response is buffered to a temporary file /var/cache/nginx/proxy_temp/7/00/0000000007 while reading upstream, client: 203.0.113.52, server: shop.example, request: "GET /api/products HTTP/1.1", upstream: "http://10.0.0.11:8080/api/products", host: "shop.example"', from: -40, every: 13 },
    { service: 'cache', level: 'info', text: '1:M * 100 changes in 300 seconds. Saving...', from: -46, every: 5 },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -45, every: 5 },
    { service: 'api', level: 'error', text: "smtplib.SMTPAuthenticationError: (535, b'5.7.8 Error: authentication failed')", from: 0, every: 1, when: orderWaitsMail },
    { service: 'api', level: 'info', text: '[1] [INFO] Listening at: http://0.0.0.0:8080 (1)', from: 0, every: 1, when: (t, world) => rightAfter('restart-api')(t, world) || rightAfter('sync')(t, world) },
  ],
  changes: [
    { before: 90, text: 'Марина поправила текст письма о заказе' },
    { before: 1140, text: 'На `db` обновили PostgreSQL: очередь писем живёт в ней' },
    { before: 0, text: 'Директор сменил пароль от почты магазина' },
    { before: 600, text: 'Ночная копия базы прошла без ошибок' },
  ],
  actions: [
    { id: 'flood', label: 'Запустить десять `worker` вместо одного', effect: 'harm', minutes: 2, says: 'Почта отказала всем десяти, решила, что её взламывают, и закрыла вход на час. Пока он не пройдёт, не поможет даже верная починка.' },
    { id: 'restart', label: 'Перезапустить `worker`', effect: 'nothing', minutes: 1, says: 'Поднялся и сразу получил тот же отказ: настройки он прочитал те же самые.' },
    { id: 'sync', label: 'Слать письма прямо из `api`, без очереди', effect: 'harm', minutes: 15, says: 'Теперь каждый заказ ждёт почту, а почта не пускает. Вместе с письмом падает сам заказ.' },
    { id: 'restart-api', label: 'Перезапустить `api`', effect: 'nothing', minutes: 1, says: 'Заказы он принимал и раньше, а писем не шлёт вовсе. Очередь этого не заметила.' },
    { id: 'password', label: 'Вписать новый пароль почты и перезапустить `worker`', effect: 'fix', minutes: 5, says: 'Пароль теперь верный. Как только почта пускает `worker`, уходит шестьдесят писем в минуту, а прибавляется двенадцать: очередь стечёт примерно за полчаса.' },
    { id: 'backup', label: 'Слать письма через запасной ящик', effect: 'relief', minutes: 10, says: 'Запасной ящик отдаёт десять писем в минуту, а приходит двенадцать. Очередь почти не растёт, но и не тает.' },
  ],
  recovered: (t, world) => did(t, world, 'password') && mailWorks(t, world) && queue(t, world) < LIMIT.queue,
  lost: (t, world) => (orderWaitsMail(t, world) ? NORM.orders : 0),
  cause: {
    ask: 'Очередь растёт ровно на двенадцать писем в минуту. Почему?',
    options: [
      { text: 'Покупателей стало больше', why: 'Запросов столько же, сколько утром. И двенадцать в минуту — обычное число заказов.' },
      { text: 'Одного `worker` мало, он не успевает', why: 'Процессор у него занят на 6 %. И успевает он шестьдесят писем в минуту, а приходит двенадцать.' },
      { text: 'Письма уходят, но попадают в спам', why: 'Тогда очередь была бы пустой: для магазина такое письмо отправлено.' },
      { text: 'Почта не пускает `worker`: пароль у него старый', why: 'Об этом строка `SMTPAuthenticationError` с кодом 535. Не уходит ни одно письмо, поэтому очередь растёт ровно на число заказов.' },
    ],
    right: 3,
  },
  prevent: {
    ask: 'Письма стояли два часа, и первой это заметила Марина. Как узнавать раньше неё?',
    options: [
      { text: 'Звонить, если самое старое письмо ждёт больше десяти минут', why: 'Здесь телефон зазвонил бы в 13:10. Возраст честнее длины: в распродажу очередь длинная, но живая, а застрявшая стареет.' },
      { text: 'Звонить, когда растут ошибки сайта', why: 'Ошибок у сайта не было. Он своё дело сделал: принял заказ и положил письмо в очередь.' },
      { text: 'Каждую ночь очищать очередь', why: 'Вместе с ней исчезнут письма, которых ждут люди. Очередь разбирают, а не выбрасывают.' },
      { text: 'Отправлять письма сразу, без очереди', why: 'Тогда беда с почтой становится бедой с заказами. Очередь для того и стоит между ними.' },
    ],
    right: 0,
  },
  debrief: {
    story:
      'В 13:00 директор сменил пароль от почты, а в настройках `worker` остался старый. Почта отвечала отказом на каждое письмо, и они копились в [[job-queue|очереди]]: по двенадцать в минуту, ровно столько, сколько заказов. Магазин этого не чувствовал, потому что письмами занят отдельный работник. По той же причине ничего не пропало: пароль вписали, и полторы тысячи писем ушли сами.',
    path: [
      'Сайт в порядке, значит, заказы ни при чём. За письма отвечает `worker`, смотри на него и на очередь.',
      'Прочитай линию очереди: ровно двенадцать в минуту, столько же приходит заказов. Не уходит ни одно письмо.',
      'Открой журнал `worker`: `SMTPAuthenticationError`, код 535. Почта не узнала пароль.',
      'Сравни с изменениями: пароль сменили в 13:00, тогда же очередь пошла вверх.',
    ],
    lesson: 'golden-signals',
  },
}
