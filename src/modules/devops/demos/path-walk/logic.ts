import { allowed, childrenOf, find, FS_TEXT, isError } from '@/core/shell/fs'
import { shopServer } from '@/core/shell/machine'
import { SHOP } from '@/core/shell/shop'

/** Прогулка по серверу магазина: карта папок и три команды, которые по ней ходят. Что где лежит, знает сам учебный сервер, поэтому ответы те же, что в терминале. */
const SERVER = shopServer()
export const HOME = `/home/${SHOP.server.user}`

export interface Dir {
  path: string
  /** Строка рисунка; колонка - это глубина. */
  row: number
  about: string
}
export const ROWS = 8
export const DIRS: readonly Dir[] = [
  { path: '/', row: 3.5, about: 'Корень. Из него растут все папки, выше ничего нет.' },
  { path: '/etc', row: 0.5, about: 'Настройки всего сервера. У каждой программы здесь свой файл или своя папка.' },
  { path: '/etc/nginx', row: 0, about: 'Настройки `nginx`: какие сайты он открывает и куда передаёт запросы.' },
  { path: '/etc/shop', row: 1, about: 'Настройки магазина. В `app.env` порт, адрес базы и пароль.' },
  { path: '/home', row: 2, about: 'Личные папки людей, по одной на каждого.' },
  { path: HOME, row: 2, about: 'Твой дом, коротко он пишется `~`. Отсюда начинается каждый вход на сервер.' },
  { path: '/opt', row: 3, about: 'Программы, которые поставили сами, а не взяли из пакетов Ubuntu.' },
  { path: '/opt/shop', row: 3, about: 'Сама программа магазина. Новая версия приезжает сюда.' },
  { path: '/srv', row: 4, about: 'Данные, которые сервер хранит или раздаёт.' },
  { path: '/srv/backups', row: 4, about: 'Сюда складывают копии базы.' },
  { path: '/tmp', row: 5, about: 'Временное. После перезагрузки здесь чисто, нужного не держи.' },
  { path: '/var', row: 6.5, about: 'Всё, что растёт само: журналы, данные базы, страницы сайта.' },
  { path: '/var/log', row: 6, about: 'Журналы. Сюда смотрят, когда что-то сломалось.' },
  { path: '/var/log/nginx', row: 6, about: 'Журналы `nginx`: `access.log` — кто заходил, `error.log` — на что он жаловался.' },
  { path: '/var/www', row: 7, about: 'Страницы сайтов, которые `nginx` отдаёт прямо с диска.' },
  { path: '/var/www/shop', row: 7, about: 'Витрина: страница, которую видит покупатель.' },
]
export const depthOf = (path: string) => path.split('/').filter(Boolean).length
export const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/'
export const nameOf = (path: string) => (path === '/' ? '/' : path.slice(path.lastIndexOf('/') + 1))
export const dirAt = (path: string) => DIRS.find((dir) => dir.path === path)
/** Лежит ли папка на дороге от корня до места, где стоят. */
export const onRoute = (path: string, cwd: string) => path === '/' || cwd === path || cwd.startsWith(`${path}/`)

/** Полный путь: от корня, от дома или от папки, где стоят. */
export function resolve(cwd: string, word: string): string {
  const full = word === '~' || word.startsWith('~/') ? `${HOME}${word.slice(1)}` : word.startsWith('/') ? word : `${cwd}/${word}`
  const parts: string[] = []
  for (const part of full.split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return `/${parts.join('/')}`
}

export interface Walk {
  cwd: string
  /** Прошлая папка, для cd -. null - после входа ещё никуда не ходили. */
  old: string | null
  log: { at: string; line: string; out: string }[]
}
export const START: Walk = { cwd: HOME, old: null, log: [{ at: HOME, line: 'pwd', out: HOME }] }

export const promptOf = (cwd: string) => `${SHOP.server.user}@${SHOP.server.name}:${cwd === HOME ? '~' : cwd}$`

function list(cwd: string, word: string): string {
  const path = resolve(cwd, word)
  const found = find(SERVER, path, SERVER.user)
  if (isError(found)) return `ls: cannot access '${word}': ${FS_TEXT[found]}`
  if (found.node.kind !== 'dir') return word
  if (!allowed(SERVER, SERVER.user, found.node, 'r')) return `ls: cannot open directory '${word}': ${FS_TEXT.EACCES}`
  return childrenOf(SERVER.disk, found.path)
    .filter((name) => !name.startsWith('.'))
    .join('  ')
}

/** Выполнить строку. Понимает cd, ls и pwd. */
export function run(walk: Walk, typed: string): Walk {
  const line = typed.trim()
  const [name = '', ...words] = line.split(/\s+/)
  const say = (out: string, next: Partial<Walk> = {}): Walk => ({ ...walk, ...next, log: [...walk.log, { at: walk.cwd, line, out }].slice(-4) })
  if (name === '') return walk
  if (name === 'pwd') return say(walk.cwd)
  if (name === 'ls') return say(words.some((word) => word.startsWith('-')) ? 'тренажёр: ключи у ls работают в разделе «Терминал»' : list(walk.cwd, words[0] ?? '.'))
  if (name !== 'cd') return say('тренажёр: здесь работают cd, ls и pwd, остальное ждёт в разделе «Терминал»')

  if (words.length > 1) return say('-bash: cd: too many arguments')
  const word = words[0] ?? '~'
  if (word === '-' && walk.old === null) return say('-bash: cd: OLDPWD not set')
  const path = word === '-' ? walk.old! : resolve(walk.cwd, word)
  const found = find(SERVER, path, SERVER.user)
  const fail = (text: string) => say(`-bash: cd: ${word}: ${text}`)
  if (isError(found)) return fail(FS_TEXT[found])
  if (found.node.kind !== 'dir') return fail(FS_TEXT.ENOTDIR)
  if (!allowed(SERVER, SERVER.user, found.node, 'x')) return fail(FS_TEXT.EACCES)
  if (!dirAt(path)) return say(`тренажёр: папки ${path} на этой карте нет, загляни туда в разделе «Терминал»`)
  return say(word === '-' ? path : '', { cwd: path, old: walk.cwd })
}

/** Куда отсюда можно пойти коротким путём. */
export const nearby = (cwd: string): string[] => [...(cwd === '/' ? [] : ['cd ..']), ...DIRS.filter((dir) => dir.path !== '/' && parentOf(dir.path) === cwd).map((dir) => `cd ${nameOf(dir.path)}`)]

export interface Riddle {
  ask: string
  at: string
  why: string
}
export const RIDDLES: readonly Riddle[] = [
  { ask: 'Где написано, к какой базе подключается магазин?', at: '/etc/shop', why: 'Настройки живут в `/etc`, а внутри у каждой программы своя папка.' },
  { ask: 'Где `nginx` записывает, кто заходил на сайт?', at: '/var/log/nginx', why: 'Всё, что растёт само, лежит в `/var`, а журналы — в `/var/log`.' },
  { ask: 'Куда приезжает новая версия программы?', at: '/opt/shop', why: 'В `/opt` кладут то, что поставили сами, а не из пакетов Ubuntu.' },
  { ask: 'Где страница, которую видит покупатель?', at: '/var/www/shop', why: 'Страницы сайтов держат в `/var/www`, `nginx` берёт их прямо с диска.' },
]
