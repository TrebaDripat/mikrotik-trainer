import { dayWave, did, doneAt, during, follow, LIMIT, mix, NORM, type Curve } from '../curves'
import type { Incident } from '../types'

const clock = '00:04'
const alertAt = 4
const day = dayWave(clock, alertAt)

/** Сервер поднимается из копии. */
const down: Curve = (t, world) => during(t, doneAt(world, 'restore'), 25)
/**
 * Какая доля людей доходит до магазина. С просроченным сертификатом остаются только свои проверки.
 * После переезда домена адрес помнят ещё час: половина ходит не туда.
 */
const reach: Curve = (t, world) => {
  const moved = doneAt(world, 'dns')
  const share = (at: number) => {
    if (down(at, world)) return 0
    if (!did(at, world, 'issue')) return did(at, world, 'dns') ? 0.015 : 0.04
    return during(at, moved, 60) ? 0.5 : 1
  }
  return follow(t, world, share, { start: 1, up: 0.8, down: 0.4, turns: [moved + 60, doneAt(world, 'restore') + 25] })
}

export const incident: Incident = {
  id: 'midnight-cert',
  clock,
  alertAt,
  intro: 'Четыре минуты первого. Кроме проверок изнутри, магазин раз в минуту открывают снаружи, как покупатель. Звонит как раз эта проверка.',
  people: 'Вместо магазина браузер показывает «Подключение не защищено» и советует уйти.',
  signals: [
    // Здесь граница снизу: плохо, когда запросов почти нет.
    { id: 'rps', of: 'api', value: (t, world) => NORM.rps * day(t) * reach(t, world), limit: 5 },
    { id: 'errors', of: 'api', value: (t, world) => (down(t, world) ? 100 : NORM.errors * reach(t, world)), limit: LIMIT.errors },
    { id: 'p95', of: 'api', value: (t, world) => (down(t, world) ? 40 : mix(150, NORM.p95, reach(t, world))), limit: LIMIT.p95 },
    { id: 'cpu', of: 'api', value: (t, world) => (down(t, world) ? 0 : 1.5 + 23.5 * day(t) * reach(t, world)), limit: LIMIT.cpu },
    { id: 'memory', of: 'api', value: (t, world) => (down(t, world) ? 0 : NORM.memory), limit: LIMIT.memory },
    { id: 'connections', of: 'db', value: (t, world) => (down(t, world) ? 0 : mix(20, NORM.connections, reach(t, world))), limit: LIMIT.connections },
  ],
  logs: [
    // О своём просроченном сертификате nginx молчит. Отказ покупателя он записывает как обычное событие, без слова error.
    { service: 'web', level: 'info', text: '[info] 29#29: *6120 SSL_do_handshake() failed (SSL: error:0A000415:SSL routines::ssl/tls alert certificate expired:SSL alert number 45) while SSL handshaking, client: 203.0.113.7, server: 0.0.0.0:443', from: 0, every: 1, when: (t, world) => !did(t, world, 'issue') && !down(t, world) },
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[92e6b3d7-4a1f-4c80-b5e9-0d7c8f2a61b4] succeeded in 0.35891274100026814s: None', from: -29, every: 4, when: (t, world) => reach(t, world) > 0.3 },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -28, every: 5, when: (t, world) => !down(t, world) },
    { service: 'cache', level: 'info', text: '1:M * Background saving terminated with success', from: -26, every: 15, when: (t, world) => !down(t, world) },
    { service: 'web', level: 'error', text: '[error] 29#29: *6087 open() "/usr/share/nginx/html/favicon.ico" failed (2: No such file or directory), client: 198.51.100.24, server: shop.example, request: "GET /favicon.ico HTTP/1.1", host: "shop.example"', from: -23, every: 9, when: (t) => t < 0 },
    { service: 'web', level: 'info', text: '[notice] 1#1: signal 1 (SIGHUP) received from 214, reconfiguring', from: 0, when: (t, world) => did(t, world, 'issue') },
    { service: 'api', level: 'info', text: '[1] [INFO] Listening at: http://0.0.0.0:8080 (1)', from: 0, when: (t, world) => did(t, world, 'restart') || t >= doneAt(world, 'restore') + 25 },
    { service: 'db', level: 'info', text: '[1] LOG:  database system is ready to accept connections', from: 0, when: (t, world) => did(t, world, 'restart') || t >= doneAt(world, 'restore') + 25 },
  ],
  changes: [
    { before: 300, text: 'Марина поменяла баннер на главной' },
    { before: 420, text: 'Илья выкатил `api` 1.4.2' },
    { before: 900, text: 'Хостинг заменил блок питания на соседнем сервере' },
    { before: 1260, text: 'Ночная копия базы прошла без ошибок' },
  ],
  actions: [
    { id: 'restart', label: 'Перезапустить `api` и базу', effect: 'nothing', minutes: 3, says: 'Они были здоровы и остались здоровы. До них просто никто не доходит: людей разворачивают на входе.' },
    { id: 'dns', label: 'Увести домен на запасной сервер', effect: 'harm', minutes: 2, says: 'Там лежит тот же просроченный сертификат. А адрес магазина запоминают на час: и после починки часть людей ещё будет ходить не туда.' },
    { id: 'issue', label: 'Выпустить новый сертификат и выполнить `nginx -s reload`', effect: 'fix', minutes: 4, says: 'Браузеры снова узнают магазин, запросы пошли. Без `reload` ничего бы не вышло: сертификат `nginx` читает только при запуске и при `reload`.' },
    { id: 'tell', label: 'Написать покупателям и принимать заказы по телефону', effect: 'relief', minutes: 3, says: 'Кто увидел сообщение, тот позвонил. Сайт от этого не открылся, но часть заказов спасена.' },
    { id: 'restore', label: 'Вернуть вчерашнюю копию сервера', effect: 'harm', minutes: 1, says: 'Теперь красное и внутри: сервер поднимается из копии, это минут двадцать пять. Сертификат в ней тот же, и срок у него тот же.' },
    { id: 'http', label: 'Пустить людей без шифрования, по `http://`', effect: 'nothing', minutes: 2, says: 'Браузеры помнят, что магазин открывается только с шифрованием, и идти отказались. И хорошо: адреса и пароли поехали бы открытым текстом.' },
  ],
  recovered: (t, world) => did(t, world, 'issue') && !down(t, world) && reach(t, world) > 0.8,
  lost: (t, world) => {
    const away = 1 - reach(t, world)
    return away < 0.2 ? 0 : NORM.orders * day(t) * away * (did(t, world, 'tell') ? 0.6 : 1)
  },
  cause: {
    ask: 'Внутри всё зелёное, а запросов почти нет. Что сломалось?',
    options: [
      { text: 'Упал `nginx`', why: 'Тогда браузер написал бы, что не удалось подключиться. А он дошёл до сервера и не поверил ему.' },
      { text: 'Ничего: ночью люди спят', why: 'К ночи запросов становится меньше плавно, за часы. А здесь обрыв за минуту, ровно в 00:00.' },
      { text: 'У сертификата кончился срок', why: 'Сертификат — это паспорт сайта. Он действовал по 23:59:59, и с полуночи браузеры отказываются заходить.' },
      { text: 'Сломался DNS', why: 'Тогда не нашлось бы само имя. А проверка снаружи дошла до сервера и споткнулась о сертификат.' },
    ],
    right: 2,
  },
  prevent: {
    ask: 'Срок был известен с первого дня. Как больше о нём не забыть?',
    options: [
      { text: 'Продлевать автоматически, а за две недели до конца звонить', why: 'Автомат не забывает, а звонок ловит день, когда сломался сам автомат. Проверять надо то, что отдаёт сервер, а не файл на диске.' },
      { text: 'Записать дату в календарь и поставить напоминание', why: 'Прошлый админ так и сделал. Он уехал, и календарь уехал вместе с ним.' },
      { text: 'Купить сертификат сразу на десять лет', why: 'Таких не выдают: предел — несколько месяцев, и его продолжают сокращать.' },
      { text: 'Обойтись без сертификата', why: 'Тогда браузер всегда будет ругаться, а всё, что вводят люди, видно по дороге.' },
    ],
    right: 0,
  },
  debrief: {
    story:
      'Этот [[certificate|сертификат]] когда-то купили и поставили на сервер руками. Он действовал по 15 марта, 23:59:59, и в полночь браузеры перестали пускать людей в магазин. Внутри всё было здорово: `api`, база и `nginx` работали, просто к ним никто не приходил. Проверки изнутри такого не видят, поэтому магазин открывают ещё и снаружи, глазами покупателя.',
    path: [
      'Ошибок нет, а запросов почти ноль. Когда внутри тихо, ищи у входа.',
      'Открой магазин так, как его открывает покупатель: `curl -I https://shop.example`. Ответ: `certificate has expired`.',
      'Спроси срок у того, что отдаёт сервер: `echo | openssl s_client -connect shop.example:443 2>/dev/null | openssl x509 -noout -enddate`.',
      'Посмотри на часы: обрыв ровно в 00:00. Так кончаются сроки, а не ломаются программы.',
    ],
    lesson: 'domain-cert',
  },
}
