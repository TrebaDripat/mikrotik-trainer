import { digits, has, letters, type Right, type Who } from '@/modules/devops/demos/chmod-switch/logic'

/** Считалка прав. Сами правила те же, что в уроке; здесь чтение того, что вписал человек, и слова. */

/** 640, 0640, rw-r-----, строка из ls -l или chmod 640 app.env. null - прав в тексте нет. */
export function readMode(text: string): number | null {
  const spelled = /(?:[r-][w-][x-]){3}/.exec(text)
  if (spelled) return [...spelled[0]].reduce((mode, letter) => mode * 2 + (letter === '-' ? 0 : 1), 0)
  const number = /(?:^|\s)0?([0-7]{3})(?:\s|$)/.exec(text)
  return number ? parseInt(number[1]!, 8) : null
}

const RIGHTS: Right[] = ['r', 'w', 'x']
const PEOPLE: { who: Who; name: string; nobody: string; many: boolean; letter: string }[] = [
  { who: 'owner', name: 'Владелец', nobody: 'Владельцу', many: false, letter: 'u' },
  { who: 'group', name: 'Группа', nobody: 'Группе', many: false, letter: 'g' },
  { who: 'other', name: 'Остальные', nobody: 'Остальным', many: true, letter: 'o' },
]
/** У папки те же буквы значат другое. */
const VERBS: Record<'file' | 'folder', Record<Right, [one: string, many: string]>> = {
  file: { r: ['читает', 'читают'], w: ['меняет', 'меняют'], x: ['запускает', 'запускают'] },
  folder: { r: ['видит список', 'видят список'], w: ['кладёт и убирает файлы', 'кладут и убирают файлы'], x: ['входит', 'входят'] },
}

const join = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} и ${words.at(-1)}`)

/** Три фразы: кому что досталось. */
export const inWords = (mode: number, folder: boolean): string[] =>
  PEOPLE.map(({ who, name, nobody, many }) => {
    const can = RIGHTS.filter((right) => has(mode, who, right)).map((right) => VERBS[folder ? 'folder' : 'file'][right][many ? 1 : 0])
    return can.length === 0 ? `${nobody} нельзя ничего` : `${name} ${can.length === 1 ? 'только ' : ''}${folder ? can.join(', ') : join(can)}`
  })

/** chmod u=rw,g=r,o= - то же самое буквами. */
export const byLetters = (mode: number): string => PEOPLE.map(({ who, letter }) => `${letter}=${RIGHTS.filter((right) => has(mode, who, right)).join('')}`).join(',')

/** Что в таких правах настораживает. null - обычное дело. */
export function warning(mode: number, folder: boolean): string | null {
  if (has(mode, 'other', 'w')) return 'Менять может любая программа на сервере, и взломанная тоже. Так не чинят: дай право одному, кому оно нужно.'
  if (folder) {
    const lost = PEOPLE.find(({ who }) => !has(mode, who, 'x') && (has(mode, who, 'r') || has(mode, who, 'w')))
    return lost ? `${lost.nobody} не хватает \`x\`: без него в папку не войти, и остальные буквы почти ничего не дают.` : null
  }
  if (has(mode, 'owner', 'x') && !has(mode, 'owner', 'r')) return 'Скрипт так не выполнится: чтобы его запустить, оболочка должна его прочитать.'
  if (has(mode, 'other', 'r')) return 'Прочитать сможет любой на сервере. Для обычного файла это нормально, для пароля или ключа нужно `640` или `600`.'
  return null
}

export { digits, letters }
