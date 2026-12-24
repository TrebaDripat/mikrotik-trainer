/** Права на файл: девять галочек, и кому что из них следует. */
export type Who = 'owner' | 'group' | 'other'
export type Right = 'r' | 'w' | 'x'

export const WHOS: readonly { id: Who; title: string; hint: string }[] = [
  { id: 'owner', title: 'Владелец', hint: 'deploy' },
  { id: 'group', title: 'Группа', hint: 'shop' },
  { id: 'other', title: 'Остальные', hint: 'все, кого выше нет' },
]
export const RIGHTS: readonly { id: Right; word: string; value: number }[] = [
  { id: 'r', word: 'читать', value: 4 },
  { id: 'w', word: 'менять', value: 2 },
  { id: 'x', word: 'запускать', value: 1 },
]

/** Кто приходит к файлу. Система смотрит сверху вниз и берёт первую подходящую строку. */
export const PEOPLE = [
  { id: 'deploy', name: 'deploy', text: 'владелец файла', who: 'owner' },
  { id: 'shop', name: 'shop', text: 'программа магазина, состоит в группе shop', who: 'group' },
  { id: 'www-data', name: 'www-data', text: 'nginx, чужой для этого файла', who: 'other' },
] as const satisfies readonly { id: string; name: string; text: string; who: Who }[]

const SHIFT: Record<Who, number> = { owner: 6, group: 3, other: 0 }
const VALUE: Record<Right, number> = { r: 4, w: 2, x: 1 }

export const has = (mode: number, who: Who, right: Right) => ((mode >> SHIFT[who]) & VALUE[right]) !== 0
export const flip = (mode: number, who: Who, right: Right) => mode ^ (VALUE[right] << SHIFT[who])
export const digits = (mode: number) => mode.toString(8).padStart(3, '0')
export const letters = (mode: number) => WHOS.map(({ id }) => RIGHTS.map(({ id: right }) => (has(mode, id, right) ? right : '-')).join('')).join('')

/** Права, которые встречаются чаще всего, и что о них думать. */
const KNOWN: Record<string, string> = {
  '644': 'Обычный файл: владелец правит, остальные только читают.',
  '755': 'Скрипт или папка: владелец правит, запускать и заходить могут все.',
  '600': 'Секрет: ключ или пароль. Закрытый ключ SSH, открытый для других, программа даже не возьмёт.',
  '640': 'Настройки с паролем: читает группа программы, чужие не видят ничего.',
  '700': 'Личный скрипт: никто, кроме владельца, его не откроет.',
  '777': 'Всем можно всё. Любая взломанная программа перепишет этот файл, поэтому так не чинят никогда.',
  '000': 'Никому нельзя ничего. Владелец ещё может вернуть права сам: файл-то его.',
}

export function verdict(mode: number): string {
  const known = KNOWN[digits(mode)]
  if (known) return known
  if (has(mode, 'other', 'w')) return 'Чужие могут менять файл. На сервере это почти всегда ошибка.'
  if (has(mode, 'owner', 'x') && !has(mode, 'owner', 'r')) return 'Запускать можно, читать нельзя. Скрипт так не выполнится: чтобы его выполнить, bash должен его прочитать.'
  if (!has(mode, 'owner', 'r')) return 'Владелец не может прочитать свой файл, хотя права поменять ему по-прежнему можно.'
  return 'Так тоже бывает. Проверь по списку справа, что каждому достаётся ровно то, что нужно.'
}
