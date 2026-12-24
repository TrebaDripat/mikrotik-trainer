/** Магазин из пяти частей: что достанется покупателю, если часть из них выключить. */
export type Part = 'web' | 'api' | 'cache' | 'db' | 'worker'

export const PARTS: readonly { id: Part; role: string }[] = [
  { id: 'web', role: 'витрина' },
  { id: 'api', role: 'цены и заказы' },
  { id: 'cache', role: 'частые ответы' },
  { id: 'db', role: 'товары, заказы' },
  { id: 'worker', role: 'письма' },
]

/** Какие части выключены. */
export type Off = readonly Part[]
export const toggle = (off: Off, part: Part): Off => (off.includes(part) ? off.filter((id) => id !== part) : [...off, part])

/** ok - как всегда, weak - работает, но хуже, bad - не работает. */
export type Mood = 'ok' | 'weak' | 'bad'
export interface Sight {
  id: 'home' | 'catalog' | 'order' | 'mail'
  title: string
  mood: Mood
  /** Состояние одним словом. */
  word: string
  text: string
}
type Seen = [Mood, string, string]

const catalog = (on: (part: Part) => boolean): Seen => {
  if (!on('web')) return ['bad', 'не открывается', 'Как и весь сайт.']
  if (!on('api')) return ['bad', 'не открывается', '`502 Bad Gateway`: `web` жив, а `api` за ним молчит.']
  if (on('cache')) return on('db') ? ['ok', 'открывается', 'Сразу: ответ уже лежит в `cache`.'] : ['weak', 'пока держится', 'Выручает память `cache`. Устареет ответ — будет ошибка.']
  return on('db') ? ['weak', 'медленнее', 'За каждым ответом `api` идёт в `db`.'] : ['bad', 'не открывается', 'Ошибка `500`: `api` жив, но взять товары ему негде.']
}
const order = (on: (part: Part) => boolean): Seen => {
  if (!on('web')) return ['bad', 'не принят', 'Кнопку нажать негде.']
  if (!on('api')) return ['bad', 'не принят', '`502 Bad Gateway`: принять его некому.']
  return on('db') ? ['ok', 'принят', 'Записан в `db`.'] : ['bad', 'не принят', 'Ошибка `500`: записать его некуда.']
}
/** Список неотправленных писем лежит в базе, поэтому worker без неё бессилен, а без web и api дошлёт старое. */
const mail = (on: (part: Part) => boolean): Seen => {
  if (!on('db')) return ['bad', 'не уходит', 'Очередь писем лежит в `db`.']
  if (!on('worker')) return ['weak', 'ждёт', 'Лежит в очереди. Отправить его некому.']
  return on('web') && on('api') ? ['ok', 'приходит', 'Следом за заказом, через `worker`.'] : ['ok', 'уходит', 'По тем заказам, что приняли раньше.']
}

export function sights(off: Off): Sight[] {
  const on = (part: Part) => !off.includes(part)
  const home: Seen = on('web') ? ['ok', 'открывается', 'Её целиком отдаёт `web`.'] : ['bad', 'не открывается', 'Браузер пишет, что не удалось подключиться.']
  const rows: [Sight['id'], string, Seen][] = [
    ['home', 'Главная', home],
    ['catalog', 'Каталог', catalog(on)],
    ['order', 'Заказ', order(on)],
    ['mail', 'Письмо о заказе', mail(on)],
  ]
  return rows.map(([id, title, [mood, word, text]]) => ({ id, title, mood, word, text }))
}

export type Wire = 'buyer-web' | 'web-api' | 'api-cache' | 'api-db' | 'db-worker' | 'worker-buyer'
/** live - по проводу идут, cut - пришли и упёрлись, idle - сюда никто не дошёл. */
export type Flow = 'live' | 'cut' | 'idle'

export function wires(off: Off): Record<Wire, Flow> {
  const on = (part: Part) => !off.includes(part)
  const flow = (from: boolean, to: boolean): Flow => (!from ? 'idle' : to ? 'live' : 'cut')
  const api = on('web') && on('api')
  return {
    'buyer-web': flow(true, on('web')),
    'web-api': flow(on('web'), on('api')),
    'api-cache': flow(api, on('cache')),
    'api-db': flow(api, on('db')),
    'db-worker': flow(on('db'), on('worker')),
    'worker-buyer': on('db') && on('worker') ? 'live' : 'idle',
  }
}

const ALONE: Record<Part, string> = {
  web: 'Закрылась дверь. Программа и база целы, но дойти до них не через что: для людей магазина нет совсем.',
  api: 'Главная на месте, и кажется, что всё цело. А спросить цену и принять заказ некому.',
  cache: 'Наш `api` умеет жить без `cache` и сам ходит в `db`. В тихий день этого не заметят, а в распродажу `db` может не выдержать.',
  db: 'Каталог ещё держится на памяти `cache`, а новых заказов нет. Всё остальное можно поставить заново, а содержимое `db` — только поднять из копии.',
  worker: 'Покупатель ничего не заметил: заказ принят. Письма копятся в очереди, и узнают об этом от людей. Включи `worker` — уйдут все.',
}

export function told(off: Off): string {
  if (off.length === 0) return 'Всё включено. Страницу отдал `web`, цены подсказал `cache`, заказ лёг в `db`, письмо отправил `worker`.'
  if (off.length === 1) return ALONE[off[0]!]
  const wall = (['web', 'api', 'db'] as const).find((part) => off.includes(part))
  return wall ? `Выключено несколько частей сразу. Покупатель идёт слева направо и упирается в первую мёртвую: здесь это \`${wall}\`.` : 'Магазин торгует, хотя две части молчат: каталог открывается дольше, а письма ждут. Снаружи это почти незаметно, поэтому за такими частями следят отдельно.'
}
