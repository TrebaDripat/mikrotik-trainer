import { did, doneAt, during, follow, LIMIT, mix, NORM, rightAfter, rise, type Curve } from '../curves'
import type { Incident, World } from '../types'

/** Каталог закрыт табличкой: за товарами в базу не ходит никто. Прогретый кэш открывает его раньше срока. */
const closed = (t: number, world: World) => during(t, doneAt(world, 'page'), 10) === 1 && !did(t, world, 'warm')

/**
 * Насколько базу завалило. Сама она не разгребёт: запрос обрывают по таймауту раньше, чем его ответ попадёт в кэш,
 * поэтому кэш остаётся пустым, а база занятой.
 */
const storm: Curve = (t, world) => follow(t, world, (at) => (did(at, world, 'warm') || closed(at, world) ? 0 : 1), { up: 0.3, down: 1.1, turns: [doneAt(world, 'page') + 10] })
const down: Curve = (t, world) => during(t, doneAt(world, 'restart-db'), 2)
/** После перезапуска база ещё и свою память растеряла: четверть часа всё читает с диска. */
const cold: Curve = (t, world) => during(t, doneAt(world, 'restart-db'), 17) * (1 - rise(t, doneAt(world, 'restart-db') + 2, 15))

/** Ответы, которые кэш держит готовыми, доля его памяти. */
const cache: Curve = (t, world) => {
  if (t <= 0) return t < 0 ? 72 : 1
  const warm = doneAt(world, 'warm')
  const little = did(t, world, 'restart-cache') ? 1 : 1 + 3 * rise(t, 0, 90)
  return mix(little, 58, 1 - Math.exp(-Math.max(0, t - warm) / 6))
}

const errors: Curve = (t, world) => (down(t, world) ? 100 : Math.max(NORM.errors, mix(NORM.errors, 40 + (did(t, world, 'copies') ? 22 : 0) + 18 * cold(t, world), storm(t, world))))

export const incident: Incident = {
  id: 'cache-cold',
  clock: '11:20',
  alertAt: 4,
  intro: 'Вторник, позднее утро. Илья пишет сам и сразу говорит, что сделал: это сэкономит полчаса поисков.',
  people: 'Каталог то висит полминуты, то падает с ошибкой.',
  signals: [
    { id: 'rps', of: 'api', value: (t, world) => (down(t, world) ? 10 : closed(t, world) ? mix(12, 15, storm(t, world)) : mix(NORM.rps, did(t, world, 'copies') ? 11 : 15, storm(t, world))) },
    { id: 'errors', of: 'api', value: errors, limit: LIMIT.errors },
    { id: 'p95', of: 'api', value: (t, world) => (down(t, world) ? 40 : mix(NORM.p95, 30_000 + 15_000 * cold(t, world), storm(t, world))), limit: LIMIT.p95 },
    { id: 'cpu', of: 'db', value: (t, world) => (down(t, world) ? 2 : mix(closed(t, world) ? 12 : NORM.cpu, 100, storm(t, world))), limit: LIMIT.cpu },
    { id: 'connections', of: 'db', value: (t, world) => (down(t, world) ? 0 : mix(NORM.connections, did(t, world, 'copies') ? LIMIT.connections : 66, storm(t, world))), limit: LIMIT.connections },
    { id: 'memory', of: 'cache', value: cache },
  ],
  logs: [
    // Redis после FLUSHALL сразу записывает на диск то, что осталось: пустоту. Кто дал команду, он не пишет.
    { service: 'cache', level: 'info', text: '1:M * DB saved on disk', from: 0 },
    { service: 'db', level: 'error', text: '[4130] ERROR:  canceling statement due to statement timeout', from: 1, every: 1, when: (t, world) => storm(t, world) > 0.5 && !down(t, world) },
    { service: 'api', level: 'error', text: 'psycopg.errors.QueryCanceled: canceling statement due to statement timeout', from: 1, every: 1, when: (t, world) => storm(t, world) > 0.5 && !down(t, world) },
    { service: 'api', level: 'error', text: 'sqlalchemy.exc.TimeoutError: QueuePool limit of size 5 overflow 10 reached, connection timed out, timeout 30.00 (Background on this error at: https://sqlalche.me/e/20/3o7r)', from: 1, every: 1, when: (t, world) => storm(t, world) > 0.9 && !down(t, world) },
    { service: 'web', level: 'error', text: '[error] 29#29: *7718 upstream timed out (110: Connection timed out) while reading response header from upstream, client: 203.0.113.7, server: shop.example, request: "GET /api/products HTTP/1.1", upstream: "http://10.0.0.11:8080/api/products", host: "shop.example"', from: 2, every: 1, when: (t, world) => storm(t, world) > 0.95 && !down(t, world) },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -28, every: 5, when: (t, world) => !down(t, world) },
    { service: 'cache', level: 'info', text: '1:M * Background saving terminated with success', from: -25, every: 5, when: (t) => t < 0 },
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[e5c80f17-2d4b-4a69-b8f3-90a7d6e1c254] succeeded in 0.38850211500038247s: None', from: -29, every: 3, when: (t, world) => !down(t, world) && storm(t, world) < 0.3 },
    { service: 'web', level: 'error', text: '[error] 29#29: *7302 open() "/usr/share/nginx/html/wp-login.php" failed (2: No such file or directory), client: 198.51.100.77, server: shop.example, request: "GET /wp-login.php HTTP/1.1", host: "shop.example"', from: -22, every: 9 },
    { service: 'db', level: 'info', text: '[1] LOG:  database system is ready to accept connections', from: 1, every: 1, when: rightAfter('restart-db', 2) },
    { service: 'web', level: 'error', text: '[error] 29#29: *7951 limiting requests, excess: 20.480 by zone "api", client: 198.51.100.24, server: shop.example, request: "GET /api/products HTTP/1.1", host: "shop.example"', from: 1, every: 1, when: (t, world) => during(t, doneAt(world, 'warm'), 4) === 1 },
  ],
  changes: [
    { before: 26, text: 'Марина поменяла цены на три кружки' },
    { before: 0, text: 'Илья сбросил кэш командой `FLUSHALL`' },
    { before: 496, text: 'Ночная копия базы прошла без ошибок' },
    { before: 1036, text: 'Выкатили `api` 1.4.2' },
  ],
  actions: [
    { id: 'copies', label: 'Добавить две копии `api`', effect: 'harm', minutes: 3, says: 'Все ждут одну базу, а теперь её спрашивают ещё настойчивее. Каждый запрос стал медленнее, и до ответа доживает меньше.' },
    { id: 'undo', label: 'Вернуть кэш, как было', effect: 'nothing', minutes: 1, says: 'Возвращать нечего: кэш жил в памяти, и её очистили. Отмены у `FLUSHALL` нет.' },
    { id: 'restart-db', label: 'Перезапустить базу', effect: 'harm', minutes: 1, says: 'Две минуты не отвечает никто, а потом станет ещё хуже: у базы была и своя память о частых строках, теперь нет и её.' },
    { id: 'page', label: 'Закрыть каталог табличкой на десять минут', effect: 'relief', minutes: 2, says: 'База отдыхает, люди видят честную табличку. Но кэш сам не наполнится: откроется каталог, и всё начнётся снова.' },
    { id: 'warm', label: 'Придержать вход и прогреть кэш главными страницами', effect: 'fix', minutes: 6, says: 'Лишних ненадолго попросили подождать, база отдышалась и наполнила кэш самым нужным. Вход открывают, и до неё снова доходят два запроса из сорока.' },
    { id: 'restart-cache', label: 'Перезапустить Redis', effect: 'nothing', minutes: 1, says: 'Он здоров, просто пуст. После перезапуска остался таким же.' },
  ],
  recovered: (t, world) => did(t, world, 'warm') && storm(t, world) < 0.02 && !down(t, world),
  lost: (t, world) => (down(t, world) ? NORM.orders : closed(t, world) ? 9 : storm(t, world) < 0.02 ? 0 : NORM.orders * Math.min(1, (errors(t, world) / 100) * 1.7)),
  cause: {
    ask: 'Очистили кэш, а легла база. Как это связано?',
    options: [
      { text: 'Раньше почти на всё отвечал кэш, теперь все идут в базу', why: 'Кэш отвечал на 38 запросов из 40, до базы доходило два в секунду. Стало сорок, в двадцать раз больше.' },
      { text: 'Вместе с кэшем стёрлась часть базы', why: 'Кэш — это копии ответов. В базе всё цело: что успевает открыться, открывается верно.' },
      { text: 'Redis сломался и тянет за собой магазин', why: 'Он отвечает мгновенно, просто ответ теперь почти всегда один: «такого не знаю».' },
      { text: 'Пришло слишком много покупателей', why: 'Запросов стало меньше, а не больше: люди устают ждать.' },
    ],
    right: 0,
  },
  prevent: {
    ask: 'Цены будут менять ещё не раз. Как сделать, чтобы это не роняло магазин?',
    options: [
      { text: 'Отказаться от кэша: нет его — нечему и ломаться', why: 'Тогда магазин жил бы так, как сейчас, каждый день.' },
      { text: 'Объявить Илье выговор, чтобы другие запомнили', why: 'Завтра на его месте будет другой человек, а команда останется под рукой. Спрашивать надо не «кто нажал», а почему это можно было нажать.' },
      { text: 'Сбрасывать только изменившиеся цены, а `FLUSHALL` запретить', why: 'Три цены — это три записи, база их не заметит. А опасные команды Redis закрывает правами, и случайно их уже не выполнить.' },
      { text: 'Сбрасывать кэш только по ночам', why: 'Станет легче, но цены меняют днём, и до ночи никто ждать не будет.' },
    ],
    right: 2,
  },
  debrief: {
    story:
      'Марина поменяла три цены, а кэш у части людей показывал старые. Илья выполнил `FLUSHALL`, и вместе с тремя ценами исчезли все готовые ответы магазина. Раньше [[redis|Redis]] отвечал на 38 запросов из 40, теперь все сорок пошли в базу. Дальше круг замкнулся: база занята, потому что кэш пуст, а кэш пуст, потому что занятая база не успевает дать ни одного долгого ответа.',
    path: [
      'Беда началась в 11:16, за минуту и без выкатки. В ту же минуту память кэша упала почти до нуля.',
      'Посмотри на базу: процессор на 100 %. А запросов к сайту меньше обычного.',
      'Проверь догадку: `redis-cli INFO commandstats` покажет строку `cmdstat_flushall:calls=1`.',
      'Базу не перезапускай и копий не добавляй. Ей нужно меньше вопросов, а не больше.',
    ],
    lesson: 'postmortem',
  },
}
