import { dayWave, did, doneAt, LIMIT, NORM, pile, wrap, type Curve } from '../curves'
import type { Incident, World } from '../types'

const clock = '03:05'
const alertAt = 5
const day = dayWave(clock, alertAt)

/** Копия базы: каждую ночь в три часа, сорок минут. Если её оборвали, скрипт пробует ещё раз в девять утра. */
const LASTS = 40
const RETRY = 360
const killed = (world: World) => {
  const at = doneAt(world, 'kill')
  return wrap(at, 1440) < LASTS ? at : Infinity
}
/** Сколько минут идёт копия, которую снимают прямо сейчас; null - никакую. */
function copying(t: number, world: World): number | null {
  const minute = wrap(t, 1440)
  const cut = killed(world)
  const sameNight = t >= cut && t < cut - wrap(cut, 1440) + 1440
  if (sameNight) return minute >= RETRY && minute < RETRY + LASTS ? minute - RETRY : null
  return minute < LASTS ? minute : null
}
const busy = (t: number, world: World) => copying(t, world) !== null

/** Ночью писем мало, и worker успевает. Утром процессор нужен ему самому: пока его занимает копия, письма ждут. */
const queue: Curve = (t, world) => {
  const stopped = doneAt(world, 'stop')
  const speed = (at: number) => (did(at, world, 'stop') ? NORM.orders * day(at) : busy(at, world) && day(at) > 0.4 ? 4 : -50)
  // Заказов к утру всё больше, поэтому после остановки считаем по четверти часа.
  return 2 + pile(t, world, speed, { turns: [RETRY, RETRY + LASTS, ...Array.from({ length: 48 }, (_, quarter) => stopped + 15 * quarter)] })
}

export const incident: Incident = {
  id: 'false-alarm',
  clock,
  alertAt,
  intro: 'Три часа ночи, пятая ночь подряд. Прошлые четыре раза к утру всё проходило само.',
  people: 'Покупатели спят. Кто не спит, заказывает как обычно.',
  signals: [
    { id: 'cpu', of: 'worker', value: (t, world) => (busy(t, world) ? (did(t, world, 'bigger') ? 46 : 89) : did(t, world, 'stop') ? 3 : 6), limit: 80 },
    { id: 'rps', of: 'api', value: (t) => NORM.rps * day(t) },
    { id: 'errors', of: 'api', value: () => NORM.errors, limit: LIMIT.errors },
    { id: 'p95', of: 'api', value: (t, world) => NORM.p95 + (busy(t, world) ? 25 : 0), limit: LIMIT.p95 },
    { id: 'queue', of: 'worker', value: queue, limit: LIMIT.queue },
    // Копия сначала ложится рядом с базой, потом уезжает в хранилище, и место возвращается.
    { id: 'disk', of: 'db', value: (t, world) => NORM.disk + (8 * (copying(t, world) ?? 0)) / LASTS, limit: LIMIT.disk },
  ],
  logs: [
    { service: 'worker', level: 'info', text: 'CRON[2101]: (deploy) CMD (/usr/local/bin/backup.sh)', from: 0, every: 1440 },
    { service: 'worker', level: 'info', text: 'CRON[6340]: (deploy) CMD (/usr/local/bin/backup.sh --if-missing)', from: RETRY, every: 1440 },
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[1f9d4b20-73ce-4a86-9b05-c6e2a8d7f431] succeeded in 0.37220845300089853s: None', from: -29, every: 5, when: (t, world) => !did(t, world, 'stop') },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -28, every: 5 },
    { service: 'db', level: 'info', text: '[5120] LOG:  duration: 1912345.120 ms  statement: COPY public.orders (id, customer_id, total, created_at) TO stdout;', from: 33, every: 1440, when: (t, world) => busy(t, world) },
    { service: 'web', level: 'error', text: '[error] 29#29: *1407 open() "/usr/share/nginx/html/wp-login.php" failed (2: No such file or directory), client: 198.51.100.77, server: shop.example, request: "GET /wp-login.php HTTP/1.1", host: "shop.example"', from: -24, every: 11 },
    { service: 'cache', level: 'info', text: '1:M * Background saving terminated with success', from: -26, every: 15 },
    { service: 'worker', level: 'info', text: 'worker: Warm shutdown (MainProcess)', from: 0, when: (t, world) => did(t, world, 'stop', 'restart') },
  ],
  changes: [
    { before: 540, text: 'Илья выкатил `api` 1.4.2' },
    { before: 700, text: 'Марина запустила акцию «Кружка месяца»' },
    { before: 1010, text: 'Хостинг предупредил о работах в субботу' },
  ],
  actions: [
    { id: 'kill', label: 'Остановить программу, которая заняла процессор', effect: 'harm', minutes: 1, says: 'Процессор свободен, но это была ночная копия базы, и она оборвалась. Скрипт заметит пропажу и начнёт заново в девять утра, уже при покупателях.' },
    { id: 'bigger', label: 'Дать серверу `worker` вдвое больше ядер', effect: 'relief', minutes: 20, says: 'Процессора теперь хватает с запасом, и телефон молчит. Но нужен он сорок минут в сутки, а платить придётся круглые сутки. База растёт, и через полгода звонки вернутся.' },
    { id: 'restart', label: 'Перезапустить `worker`', effect: 'nothing', minutes: 1, says: 'Процессор занимает другая программа на том же сервере, и перезапуска она не заметила.' },
    { id: 'rule', label: 'Переписать оповещение: звонить, когда плохо людям', effect: 'fix', minutes: 10, says: 'Телефон теперь следит за ошибками, временем ответа и очередью писем. Процессор остался на графике: он пригодится, когда ищут причину.' },
    { id: 'silence', label: 'Заглушить оповещение до утра', effect: 'relief', minutes: 1, says: 'Сегодня тихо. Но правило осталось прежним, и завтра в три телефон зазвонит снова.' },
    { id: 'stop', label: 'Остановить `worker` до утра', effect: 'harm', minutes: 1, says: 'Процессор по-прежнему занят: нагрузка шла не от него. Зато письма о ночных заказах встали в очередь.' },
  ],
  recovered: (t, world) => did(t, world, 'rule'),
  // Заказы идут всю ночь: этому происшествию терять нечего.
  lost: () => 0,
  cause: {
    ask: 'Что происходит в три часа ночи?',
    options: [
      { text: '`worker` зависает', why: 'Зависший не отпустил бы процессор сам, и письма бы стояли. А они уходят, и через сорок минут всё стихает.' },
      { text: 'На сервере завёлся чужой майнер', why: 'Проверить стоило, подозрение здравое. Но майнер не уходит через сорок минут, а процессор здесь занимают свои `pg_dump` и `gzip`, запущенные по расписанию.' },
      { text: 'Ночью приходит больше людей', why: 'Это самый тихий час: восемь-девять запросов в секунду вместо сорока.' },
      { text: 'Снимается ночная копия базы', why: 'В 03:00 в журнале строка `CRON` и `/usr/local/bin/backup.sh`. Копию сорок минут сжимают, процессор занят, и никому от этого не хуже.' },
    ],
    right: 3,
  },
  prevent: {
    ask: 'Каким должно быть оповещение, ради которого не жалко проснуться?',
    options: [
      { text: 'С порогом повыше: 95 % вместо 80', why: 'Копия подрастёт и дойдёт и до 95. А вопрос «больно ли от этого людям» так никто и не задал.' },
      { text: 'О том, что больно людям и не может ждать утра', why: 'Ошибки, долгие ответы, письма, которые не уходят. Остальное подождёт: задачей в списке или линией на графике.' },
      { text: 'Никаким: ночью телефон лучше выключать', why: 'Однажды ночью магазин правда ляжет, и до утра об этом никто не узнает.' },
      { text: 'Обо всём, что отличается от обычного', why: 'Тогда звонков станет двадцать за ночь. К третьему перестают вставать, и настоящий пропустят вместе с пустыми.' },
    ],
    right: 1,
  },
  debrief: {
    story:
      'Каждую ночь в 03:00 скрипт снимает копию базы и сжимает её. На сорок минут это занимает весь процессор сервера, где живёт `worker`: так и задумано, ночью он свободен. Пять дней назад на все серверы поставили одно и то же правило: CPU выше 80 % — звонок. Правило не спрашивает, плохо ли от этого кому-нибудь, и пять ночей подряд будило людей зря. Опасна тут привычка: к настоящей аварии уже никто не встанет.',
    path: [
      'Начни с людей: ошибок нет, ответы быстрые, письма уходят. Никому не больно, значит, спешить некуда.',
      'Посмотри на время: пять ночей, одна и та же минута. Так работает расписание, а не поломка.',
      'Найди его: `crontab -l` на сервере `worker`, строка `0 3 * * * /usr/local/bin/backup.sh`.',
      'Кто занял процессор, покажет `top`: сверху `gzip` и `pg_dump`.',
    ],
    lesson: 'alerts',
  },
}
