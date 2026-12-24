import type { Incident } from './types'

/** Маленькое происшествие для проверок: неудачный выпуск, который лечится откатом. Числа ровные, чтобы итог считался в уме. */
export const SAMPLE: Incident = {
  id: 'bad-release',
  clock: '00:03',
  alertAt: 5,
  intro: 'Ночь, в магазине тихо.',
  people: 'Каталог открывается, а заказ не оформить.',
  signals: [
    { id: 'rps', of: 'web', value: () => 40 },
    { id: 'errors', of: 'api', limit: 5, value: (t, { done }) => (t < 0 || (done.rollback !== undefined && t > done.rollback) ? 0 : done.debug !== undefined ? 60 : 35) },
    { id: 'cpu', of: 'db', limit: 90, value: (_, { done }) => (done.debug === undefined ? 25 : 100) },
    { id: 'connections', of: 'db', limit: 97, value: (t) => (t < 0 ? 22 : 97) },
  ],
  logs: [
    { service: 'db', level: 'error', text: 'ERROR:  column orders.delivery_slot does not exist at character 19', from: 0, every: 1, when: (_, { done }) => done.rollback === undefined },
    { service: 'api', level: 'error', text: 'psycopg.errors.UndefinedColumn: column orders.delivery_slot does not exist', from: 0, every: 1, when: (_, { done }) => done.rollback === undefined },
    { service: 'api', level: 'info', text: 'shop-api 1.4.2 слушает 0.0.0.0:8080', from: 0, when: (_, { done }) => done.rollback !== undefined },
  ],
  changes: [
    { before: 1, text: 'Илья выкатил `api` 1.5.0' },
    { before: 600, text: 'Марина поменяла цены' },
  ],
  actions: [
    { id: 'restart', label: 'Перезапустить `api`', effect: 'nothing', minutes: 2, says: 'Образ тот же, и ошибка та же.' },
    { id: 'debug', label: 'Включить подробный журнал', effect: 'harm', minutes: 1, says: 'Теперь и база занята до предела.' },
    { id: 'rollback', label: 'Откатить `api` на 1.4.2', effect: 'fix', minutes: 3, says: 'Старый код нового столбца не просит.' },
  ],
  recovered: (t, { done }) => done.rollback !== undefined && t > done.rollback,
  lost: (t, { done }) => (t >= 0 && (done.rollback === undefined || t <= done.rollback) ? 4 : 0),
  cause: {
    ask: 'Почему заказы перестали оформляться?',
    options: [
      { text: 'База упала', why: 'Каталог тоже ходит в базу, а он жив.' },
      { text: 'Код ждёт столбец, которого в базе нет', why: 'Об этом прямо сказано в журнале.' },
    ],
    right: 1,
  },
  prevent: {
    ask: 'Что сделать, чтобы это не повторилось?',
    options: [
      { text: 'Менять базу раньше кода', why: 'Тогда новый код найдёт столбец на месте.' },
      { text: 'Выкатывать только днём', why: 'Ошибка была бы той же, просто при свидетелях.' },
    ],
    right: 0,
  },
  debrief: {
    story: 'Новый код спросил столбец, которого в базе ещё не было.',
    path: ['Ошибки начались в одну минуту с выкаткой.', 'В журнале `api` назван столбец.'],
    lesson: 'incident',
  },
}
