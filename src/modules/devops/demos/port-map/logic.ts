import { SHOP } from '@/core/shell/shop'

/** Дорога до программы в контейнере: кто стучится, какие двери по пути и за какой гость застрял. */

/** Порт сервера, левое число -p. none - проброса нет, self - открыт только самому серверу. */
export type Left = 'none' | '80' | '8080' | 'self'
/** Порт контейнера, правое число. Программа всегда ждёт на 8080. */
export type Right = '8080' | '80'
export type Listen = '0.0.0.0' | '127.0.0.1'
export interface Setup {
  left: Left
  right: Right
  listen: Listen
}

/** Загадка урока: порт проброшен, контейнер здоров, а страница не открывается. */
export const START: Setup = { left: '8080', right: '8080', listen: '127.0.0.1' }

export type Who = 'buyer' | 'server' | 'neighbour' | 'health'
export const VISITORS = [
  { id: 'buyer', name: 'Покупатель', from: 'из интернета' },
  { id: 'server', name: 'Ты', from: 'прямо на сервере' },
  { id: 'neighbour', name: 'Контейнер web', from: 'сосед по сети Docker' },
  { id: 'health', name: 'Проверка здоровья', from: 'изнутри контейнера' },
] as const satisfies readonly { id: Who; name: string; from: string }[]

/** Двери снаружи внутрь. */
export const DOORS = ['server', 'container', 'program'] as const
export type Door = (typeof DOORS)[number]
/** С какой двери гость начинает: сосед идёт мимо сервера, проверка уже внутри. */
const ENTERS: Record<Who, number> = { buyer: 0, server: 0, neighbour: 1, health: 2 }

/** Дверь, за которую гость не прошёл. null - программа ответила. */
export function stuckAt({ left, right, listen }: Setup, who: Who): Door | null {
  if (who === 'health') return null
  if (who !== 'neighbour') {
    if (left === 'none' || (left === 'self' && who === 'buyer')) return 'server'
    if (right !== '8080') return 'container'
  }
  return listen === '127.0.0.1' ? 'program' : null
}

/** pass - прошёл, stuck - застрял, aside - сюда не заходит, unseen - не дошёл. */
export type Step = 'pass' | 'stuck' | 'aside' | 'unseen'
export function walk(setup: Setup, who: Who): Record<Door, Step> {
  const stuck = stuckAt(setup, who)
  const end = stuck === null ? DOORS.length : DOORS.indexOf(stuck)
  const step = (at: number): Step => (at < ENTERS[who] ? 'aside' : at < end ? 'pass' : at === end ? 'stuck' : 'unseen')
  return { server: step(0), container: step(1), program: step(2) }
}

const PUBLISH: Record<Left, string> = { none: '', '80': '80:', '8080': '8080:', self: '127.0.0.1:8080:' }
/** Кусок команды, который отвечает за проброс. */
export const publish = ({ left, right }: Setup) => (left === 'none' ? '' : `-p ${PUBLISH[left]}${right}`)

/** Сеть в команде не названа, значит, это сеть по умолчанию: имён в ней нет, и сосед приходит по адресу. */
const API_IP = '172.17.0.3'

/** Адрес, по которому гость стучится. */
export function address({ left }: Setup, who: Who): string {
  const port = left === '80' ? '' : ':8080'
  if (who === 'buyer') return `http://${SHOP.domain}${port}`
  if (who === 'server') return `curl localhost${port}/health`
  return who === 'neighbour' ? `curl ${API_IP}:8080/health` : 'http://127.0.0.1:8080/health'
}

/** Что он видит в ответ: строки настоящих программ. */
export function reply(setup: Setup, who: Who): string {
  if (who === 'health') return 'docker ps: Up 2 minutes (healthy)'
  const stuck = stuckAt(setup, who)
  if (who === 'buyer') return stuck ? 'Не удаётся открыть страницу' : 'Каталог открылся'
  if (!stuck) return `{"status":"ok","db":"up","version":"${SHOP.versions.now}"}`
  if (who === 'neighbour') return `curl: (7) Failed to connect to ${API_IP} port 8080 after 0 ms: Could not connect to server`
  return stuck === 'server' ? "curl: (7) Failed to connect to localhost port 8080 after 0 ms: Couldn't connect to server" : 'curl: (56) Recv failure: Connection reset by peer'
}

export function told(setup: Setup, who: Who): string {
  const { left, listen } = setup
  if (who === 'health') return 'Проверка живёт внутри, поэтому у неё всё хорошо, пока программа работает. Открыта ли дорога снаружи, она не знает.'
  switch (stuckAt(setup, who)) {
    case 'server':
      return left === 'none' ? 'Порт не проброшен. Контейнер работает, но снаружи его как будто нет.' : 'Слева написано `127.0.0.1`: порт открыт только самому серверу. Покупатель пришёл не с него.'
    case 'container':
      return 'Проброс привёл на порт 80 внутри контейнера, а там никого: программа ждёт на 8080. Правое число спрашивают у программы.'
    case 'program':
      return `${who === 'neighbour' ? 'Проброс соседу не нужен, но' : 'До контейнера гость дошёл, но'} программа слушает ${listen}, то есть только сама себя. Чтобы она слышала гостей, нужен \`0.0.0.0\`.`
    case null:
      if (who === 'neighbour') return 'Соседу проброс не нужен: по сети Docker он приходит прямо на порт 8080 контейнера.'
      if (left === 'self') return 'Открывается, но только отсюда. Так прячут программу за nginx, который стоит на этом же сервере.'
      return left === '80' ? 'Снаружи 80, внутри 8080, и программа слушает всех. Порт 80 браузер подставляет сам, поэтому в адресе его нет.' : 'Гость дошёл до программы. Левое число попало в адрес: без `:8080` ничего не откроется. Попробуй слева 80.'
  }
}
