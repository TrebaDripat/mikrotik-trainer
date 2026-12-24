import { HOSTS } from '@/shared/net/plan'
import { problemOf, roomCount, roomOf, type DeviceId, type Octets, type Relation } from '../logic/rooms'

export const DEVICE_NAMES: Record<DeviceId, string> = {
  router: 'Роутер',
  camera: HOSTS.camera.name,
  printer: 'Принтер',
  tv: 'Телевизор',
  laptop: HOSTS.laptop.name,
}

/** plural(2, 'комната', 'комнаты', 'комнат') -> «комнаты» */
export function plural(n: number, one: string, few: string, many: string): string {
  const tail = n % 100
  if (tail >= 11 && tail <= 14) return many
  if (n % 10 === 1) return one
  return n % 10 >= 2 && n % 10 <= 4 ? few : many
}

export const roomsText = (count: number) => `${count} ${plural(count, 'комната', 'комнаты', 'комнат')}`
export const seatsText = (count: number) => `${count} ${plural(count, 'место', 'места', 'мест')}`

export function headline(prefix: number): string {
  const seats = seatsText(roomOf(0, prefix).seats)
  return prefix === 24 ? `Маска /24: 1 комната на ${seats}` : `Маска /${prefix}: ${roomsText(roomCount(prefix))} по ${seats}`
}

export function relationText(viewer: DeviceId, other: DeviceId, link: Relation): string {
  if (link === 'self') return 'ты здесь'
  if (link === 'direct') return 'напрямую'
  if (link === 'broken') return 'связи нет'
  if (viewer === 'router') return 'за стеной'
  return other === 'router' ? 'выхода нет' : 'нужен роутер'
}

/** Почему этот адрес не годится; null - годится. */
export function problemText(id: DeviceId, octets: Octets, prefix: number): string | null {
  const problem = problemOf(id, octets, prefix)
  if (!problem) return null
  const octet = octets[id]
  if (problem.kind === 'taken') return `.${octet} уже занят, там ${DEVICE_NAMES[problem.by].toLowerCase()}. Двое с одним адресом мешают друг другу.`
  const room = roomOf(octet, prefix)
  const what = problem.kind === 'network' ? 'табличка на двери, адрес сети' : 'громкоговоритель, широковещательный адрес'
  return `При маске /${prefix} адрес .${octet} — ${what}. Устройству его не дают, бери от .${room.first} до .${room.last}.`
}

export const outsideText = (octet: number) => `Последнее число бывает от 0 до 255. Устройство осталось на .${octet}.`

export const ROUTER_HERE = 'Роутер сидит здесь: через него комната выходит наружу.'
export const ROUTER_AWAY = 'Роутера здесь нет: наружу не выйти, пока у него нет адреса и в этой комнате.'

export function plainTalk(prefix: number): string {
  if (prefix === 24) return 'Адрес — место в комнате, маска — где стоят стены. При /24 стен нет: все сидят вместе и видят друг друга.'
  if (prefix === 25) return 'Одна стена, и комнат стало две. Адреса те же, но напрямую видны только соседи по комнате.'
  if (prefix === 30) return 'Теснее некуда: два места на комнату. Такие делают для провода между двумя роутерами.'
  return 'Каждый шаг вправо делит комнаты пополам. Посылки из комнаты в комнату носит только роутер.'
}

/** Чего стены не делают: без этого ученик решит, что гостей можно отделить одной маской. */
export const WALL_NOTE = 'Стены стоят только в настройках: провод на одном свитче у всех общий, и чужой легко впишет себе адрес из соседней комнаты. По-настоящему сети разделяют VLAN и правило в Firewall.'

export const TRY_IT = 'Попробуй: дай принтеру .64 и поставь маску /26.'

export const SPECIAL_MASKS: { mask: string; text: string }[] = [
  { mask: '/31', text: 'Два адреса без таблички и громкоговорителя. Только для провода между двумя роутерами; новичку проще взять /30.' },
  { mask: '/32', text: 'Ровно один адрес. Забудешь маску в поле Address — WinBox поставит /32, и роутер останется в комнате один.' },
]
