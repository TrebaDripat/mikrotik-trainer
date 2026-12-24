/** Что случилось на дороге запроса, каким числом об этом скажут и к кому с этим идти. */
export type NodeId = 'buyer' | 'nginx' | 'api' | 'db'

export const NODES = [
  { id: 'buyer', title: 'Покупатель' },
  { id: 'nginx', title: 'nginx' },
  { id: 'api', title: 'Программа' },
  { id: 'db', title: 'База' },
] as const satisfies readonly { id: NodeId; title: string }[]

export interface Case {
  id: string
  /** Кнопка: что произошло на самом деле. */
  title: string
  /** null - ответа не было совсем. */
  code: number | null
  /** Слова рядом с числом, как их пишет сервер. */
  phrase: string
  /** Кто ответил. null - ответить было некому. */
  speaker: NodeId | null
  /** Последний, до кого запрос дошёл. */
  reached: NodeId
  /** У кого беда. null - беды нет. */
  broken: NodeId | null
  happened: string
  go: string
  /** С какой команды начать. */
  look?: string
}

export const CASES: readonly Case[] = [
  {
    id: 'ok', title: 'Всё в порядке', code: 200, phrase: 'OK', speaker: 'api', reached: 'db', broken: null,
    happened: 'Запрос дошёл до базы и вернулся с каталогом.',
    go: 'Ни к кому. Так выглядит обычный день.',
  },
  {
    id: 'moved', title: 'Зашли по http', code: 301, phrase: 'Moved Permanently', speaker: 'nginx', reached: 'nginx', broken: null,
    happened: '`nginx` ответил сам: «приходи по `https`». Браузер перейдёт, человек ничего не заметит.',
    go: 'Ни к кому, это не ошибка.',
  },
  {
    id: 'typo', title: 'Опечатка в адресе', code: 404, phrase: 'Not Found', speaker: 'nginx', reached: 'nginx', broken: 'buyer',
    happened: 'Сервер жив, поискал страницу и честно сказал, что её нет.',
    go: 'К тому, кто дал ссылку. Если она стоит на нашем сайте, правим её сами.',
    look: "grep ' 404 ' /var/log/nginx/access.log",
  },
  {
    id: 'closed', title: 'Закрытый файл', code: 403, phrase: 'Forbidden', speaker: 'nginx', reached: 'nginx', broken: 'buyer',
    happened: 'Файл есть, но показывать его `nginx` не имеет права.',
    go: 'Ни к кому, если так задумано. Если страница для всех, проверь права на файл.',
    look: 'ls -l /var/www/shop',
  },
  {
    id: 'bug', title: 'Ошибка в программе', code: 500, phrase: 'Internal Server Error', speaker: 'api', reached: 'api', broken: 'api',
    happened: 'Программа споткнулась и сама об этом сказала. `nginx` только передал ответ.',
    go: 'К Илье, и сразу с последней ошибкой из журнала.',
    look: 'journalctl -u shop-api -n 50',
  },
  {
    id: 'dead', title: 'Программа упала', code: 502, phrase: 'Bad Gateway', speaker: 'nginx', reached: 'nginx', broken: 'api',
    happened: '`nginx` постучался к программе, а там никого. Сам он жив, поэтому и смог ответить.',
    go: 'К тебе: узнать, отчего она упала, и поднять.',
    look: 'systemctl status shop-api',
  },
  {
    id: 'works', title: 'Закрыто на работы', code: 503, phrase: 'Service Temporarily Unavailable', speaker: 'nginx', reached: 'nginx', broken: 'nginx',
    happened: '`nginx` велели отвечать всем «зайдите позже». Тем же числом отказывают, когда гостей больше, чем готовы принять.',
    go: 'К тебе: не забыли ли открыть магазин после работ и какая сейчас нагрузка.',
    look: 'uptime',
  },
  {
    id: 'slow', title: 'Программа задумалась', code: 504, phrase: 'Gateway Time-out', speaker: 'nginx', reached: 'api', broken: 'api',
    happened: '`nginx` отдал запрос, подождал минуту и сдался. Программа жива, но всё ещё занята.',
    go: 'К тебе и к Илье: что тормозит. Чаще всего это тяжёлый запрос к базе или чужая служба.',
    look: 'journalctl -u shop-api --since "5 min ago"',
  },
  {
    id: 'off', title: 'Сервер выключен', code: null, phrase: 'кода нет', speaker: null, reached: 'buyer', broken: 'nginx',
    happened: 'Ответить некому, поэтому и числа нет. Браузер сам пишет, что подключиться не удалось.',
    go: 'К хостингу и к сети: включена ли машина, тот ли адрес, открыт ли порт.',
    look: 'ping shop.example',
  },
]

/** Чья ошибка: хватает первой цифры. */
export function blame(code: number | null): { text: string; tone: 'ok' | 'asks' | 'bad' } {
  if (code === null) return { text: 'До HTTP дело не дошло', tone: 'bad' }
  if (code < 400) return { text: 'Ошибки нет', tone: 'ok' }
  return code < 500 ? { text: 'Дело в просьбе, сервер исправен', tone: 'asks' } : { text: 'Просьба верная, не справился сервер', tone: 'bad' }
}

export type NodeState = 'passed' | 'broken' | 'unreached'
export function stateOf(node: NodeId, { reached, broken }: Case): NodeState {
  if (node === broken) return 'broken'
  const at = (id: NodeId) => NODES.findIndex((item) => item.id === id)
  return at(node) <= at(reached) ? 'passed' : 'unreached'
}
