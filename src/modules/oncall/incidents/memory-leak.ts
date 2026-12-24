import { dayWave, did, doneAt, during, LIMIT, NORM, rightAfter, rise, saw, wrap, type Curve } from '../curves'
import type { Incident, World } from '../types'

const clock = '04:12'
const alertAt = 722
const day = dayWave(clock, alertAt)

/** Свежий api занимает 310 МБ. До предела в 512 МБ он доходит за три часа, до гигабайта - за десять с половиной. */
const FRESH = 310
const TO_512 = 180
const TO_1024 = 636

/** Последний зуб пилы: с какой минуты api копит память, до какого предела и давно ли ядро убило его на этом пути. */
function tooth(t: number, world: World): { since: number; period: number; limit: number; killed: number } {
  // После отката копить нечего: дальше пила не растёт.
  const stop = Math.min(t, doneAt(world, 'rollback'))
  let [since, period, limit] = [0, TO_512, 512]
  const deeds = ['restart', 'reboot', 'limit'].map((id) => ({ id, at: doneAt(world, id) })).filter(({ at }) => at <= stop)
  for (const { id, at } of deeds.sort((x, y) => x.at - y.at)) {
    if (id !== 'limit') since = at
    // Предел меняют на ходу, накопленное остаётся.
    else [since, period, limit] = [at - wrap(at - since, period), TO_1024, 1024]
  }
  const rounds = Math.floor((stop - since) / period)
  return { since, period, limit, killed: rounds > 0 ? since + rounds * period : -Infinity }
}
const memory: Curve = (t, world) => {
  const { since, period, limit } = tooth(t, world)
  return (100 * (t < 0 || did(t, world, 'rollback') ? FRESH : saw(t - since, period, FRESH, limit))) / limit
}
/** Сервер перезагружается: четыре минуты нет никого. */
const down: Curve = (t, world) => during(t, doneAt(world, 'reboot'), 4)
/** Процесс убит посреди работы. Сам обрыв короче минуты, но долю ошибок считают за пять, и столько же держится пик. */
const spike: Curve = (t, world) => Math.max(0, 1 - (t - tooth(t, world).killed) / 5)

const errors: Curve = (t, world) => (down(t, world) ? 100 : Math.max(NORM.errors, 9 * spike(t, world), 3 * during(t, doneAt(world, 'restart'), 1)))
const killedNow = (t: number, world: World) => t - tooth(t, world).killed < 1
/** За каждым товаром идут в базу, пока кэш не наполнится снова. */
const coldCache: Curve = (t, world) => during(t, doneAt(world, 'flush'), 15) * (1 - rise(t, doneAt(world, 'flush'), 15))

export const incident: Incident = {
  id: 'memory-leak',
  clock,
  alertAt,
  intro: 'Глубокая ночь. Телефон звонит из-за перезапуска, который уже прошёл: ошибки на глазах сходят на нет.',
  people: 'Раз в три часа несколько человек подряд видят `502 Bad Gateway`, через минуту всё снова работает.',
  signals: [
    { id: 'memory', of: 'api', value: memory, limit: LIMIT.memory },
    { id: 'errors', of: 'api', value: errors, limit: LIMIT.errors },
    { id: 'rps', of: 'api', value: (t, world) => NORM.rps * day(t) * (down(t, world) ? 0.3 : 1) },
    { id: 'p95', of: 'api', value: (t, world) => (down(t, world) ? 40 : NORM.p95 + 420 * spike(t, world) + 1100 * coldCache(t, world)), limit: LIMIT.p95 },
    { id: 'cpu', of: 'api', value: (t, world) => (down(t, world) ? 0 : 3 + 22 * day(t)), limit: LIMIT.cpu },
    { id: 'connections', of: 'db', value: (t, world) => (down(t, world) ? 0 : NORM.connections + 14 * coldCache(t, world)), limit: LIMIT.connections },
  ],
  logs: [
    { service: 'kernel', level: 'warning', text: 'gunicorn invoked oom-killer: gfp_mask=0xcc0(GFP_KERNEL), order=0, oom_score_adj=0', from: 1, every: 1, when: killedNow },
    { service: 'kernel', level: 'error', text: 'Memory cgroup out of memory: Killed process 4121 (gunicorn) total-vm:512204kB, anon-rss:271460kB, file-rss:9216kB, shmem-rss:0kB, UID:1000 pgtables:812kB oom_score_adj:0', from: 1, every: 1, when: killedNow },
    { service: 'api', level: 'error', text: '[1] [ERROR] Worker (pid:17) was sent SIGKILL! Perhaps out of memory?', from: 1, every: 1, when: killedNow },
    { service: 'web', level: 'error', text: '[error] 29#29: *1234 upstream prematurely closed connection while reading response header from upstream, client: 203.0.113.7, server: shop.example, request: "GET /api/products HTTP/1.1", upstream: "http://10.0.0.11:8080/api/products", host: "shop.example"', from: 1, every: 1, when: killedNow },
    { service: 'api', level: 'info', text: '[31] [INFO] Booting worker with pid: 31', from: 1, every: 1, when: (t, world) => killedNow(t, world) || rightAfter('restart')(t, world) || rightAfter('rollback')(t, world) },
    { service: 'db', level: 'info', text: '[62] LOG:  checkpoint starting: time', from: -28, every: 15, when: (t, world) => !down(t, world) },
    { service: 'cache', level: 'info', text: '1:M * Background saving terminated with success', from: -26, every: 20, when: (t, world) => !down(t, world) },
    { service: 'worker', level: 'info', text: '[INFO/ForkPoolWorker-1] Task shop.tasks.send_order_email[f4b8d216-5e90-4a37-9c1b-e6720d3fa95c] succeeded in 0.36940115600009426s: None', from: -29, every: 7, when: (t, world) => !down(t, world) },
    { service: 'web', level: 'error', text: '[error] 29#29: *1407 open() "/usr/share/nginx/html/wp-login.php" failed (2: No such file or directory), client: 198.51.100.77, server: shop.example, request: "GET /wp-login.php HTTP/1.1", host: "shop.example"', from: -20, every: 47, when: (t, world) => !down(t, world) },
  ],
  changes: [
    { before: 130, text: 'Марина завела скидку на кружку «Сервер»' },
    { before: 0, text: 'Илья выкатил `api` 1.5.0: цены теперь сами обновляются каждую минуту' },
    { before: 400, text: 'На `shop-1` обновили `nginx`' },
    { before: 790, text: 'Ночная копия базы прошла без ошибок' },
  ],
  actions: [
    { id: 'limit', label: 'Поднять предел памяти с 512 МБ до 1 ГБ', effect: 'relief', minutes: 2, says: 'До следующего падения теперь больше десяти часов вместо трёх. Но память утекает с той же скоростью, и утром разбираться всё равно придётся.' },
    { id: 'reboot', label: 'Перезагрузить сервер целиком', effect: 'harm', minutes: 1, says: 'Вместе с `api` на четыре минуты ложится всё остальное. Память освободится, но версия та же, и через три часа всё повторится.' },
    { id: 'logs', label: 'Удалить старые журналы сервера', effect: 'nothing', minutes: 1, says: '`journalctl --vacuum-size=200M` освободил место на диске, а кончается память. Её линия даже не вздрогнула.' },
    { id: 'rollback', label: 'Откатить `api` на 1.4.2', effect: 'fix', minutes: 2, says: 'Линия памяти легла ровно: прошлая версия ничего не копит. Искать, где течёт 1.5.0, будут днём и не на живом магазине.' },
    { id: 'restart', label: 'Перезапустить `api`', effect: 'relief', minutes: 1, says: 'Память снова 310 МБ, впереди три спокойных часа. Это передышка, а не лечение: та же версия опять начала копить.' },
    { id: 'flush', label: 'Сбросить кэш, чтобы освободить память', effect: 'harm', minutes: 1, says: 'У Redis своя память, и `api` от этого не легче. Зато за каждым товаром теперь идут в базу, и четверть часа каталог будет тормозить.' },
  ],
  recovered: (t, world) => did(t, world, 'rollback') && errors(t, world) < LIMIT.errors,
  lost: (t, world) => (errors(t, world) > LIMIT.errors ? NORM.orders * day(t) * (errors(t, world) / 100) : 0),
  cause: {
    ask: 'Почему `api` падает каждые три часа, как по расписанию?',
    options: [
      { text: 'Версия 1.5.0 копит память, пока не дойдёт до предела', why: 'Линия каждый раз поднимается ровно до 512 МБ, и ядро убивает процесс. В его журнале об этом строка `Memory cgroup out of memory`, и после неё всё начинается сначала.' },
      { text: 'Кто-то перезапускает его по расписанию', why: 'Перезапуск по расписанию вежливый, и ядро о нём не пишет. А здесь в его журнале `Killed process`.' },
      { text: 'В эти часы на сайт приходит много людей', why: 'Днём и ночью между падениями одни и те же три часа, а людей ночью впятеро меньше.' },
      { text: 'Серверу не хватает памяти', why: 'Слово `cgroup` в строке ядра значит, что кончился предел одного контейнера. У самого сервера память есть.' },
    ],
    right: 0,
  },
  prevent: {
    ask: 'От выкатки до первого падения прошло три часа. Как заметить такое раньше?',
    options: [
      { text: 'Перезапускать `api` каждые два часа по расписанию', why: 'Так живут, пока ищут причину. Но это костыль: утечка останется и однажды ускорится.' },
      { text: 'Снять с контейнера предел памяти', why: 'Тогда `api` будет расти, пока не съест память всего сервера, и ядро может убить уже базу.' },
      { text: 'Убрать оповещение о перезапусках', why: 'Падения останутся, просто рассказывать о них будут покупатели.' },
      { text: 'Сравнивать память до выкатки и через час после неё', why: 'Наклон виден сразу: за час 310 МБ превратились в 377. До первого падения оставалось ещё два часа.' },
    ],
    right: 3,
  },
  debrief: {
    story:
      'В 16:10 выкатили 1.5.0. Она раз в минуту перечитывает цены, а прошлый список не выбрасывает, и каждая минута добавляет чуть больше мегабайта. За три часа набегало с 310 до 512 МБ, это предел контейнера. Ядро убивало процесс, запросы в нём обрывались, `gunicorn` поднимал новый, и всё начиналось сначала. Поэтому каждый раз казалось, что прошло само.',
    path: [
      'Растяни график памяти на сутки: вместо линии пила с ровными зубьями.',
      'Найди, где зубья начались: в 16:10, с выкаткой 1.5.0. До неё линия ровная.',
      'Спроси у ядра, кого оно убивало: `sudo dmesg -T | grep -i "killed process"`.',
      'Слова `Memory cgroup` значат предел контейнера. Поднимать его без толку, пока память течёт.',
    ],
    lesson: 'processes',
  },
}
