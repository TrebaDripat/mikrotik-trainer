import { PLAN } from '@/shared/net/plan'

/** Состояние пакета роутер выводит из своей таблицы: есть ли запись, ждали ли его, понятно ли начало. */
export type State = 'new' | 'established' | 'related' | 'invalid'

export interface Packet {
  /** Отправитель и получатель вместе с портом. Белый адрес роутера уже обращён обратно в ноутбук. */
  from: string
  to: string
  /** Чем пакет представляется: просит начать, отвечает на просьбу или продолжает. */
  kind: 'ask' | 'reply'
  /** Роутер подслушал в уже открытом разговоре, что с этого адреса придёт ещё одна сессия. */
  expected?: boolean
}

export interface Conn {
  from: string
  to: string
  replied: boolean
  related: boolean
}

export function classify(table: readonly Conn[], packet: Packet): State {
  const known = table.some((conn) => (conn.from === packet.from && conn.to === packet.to) || (conn.from === packet.to && conn.to === packet.from))
  if (known) return packet.kind === 'reply' ? 'established' : 'new'
  if (packet.kind === 'reply') return 'invalid'
  return packet.expected ? 'related' : 'new'
}

/** Непрошеный гость снаружи: новый и ни с чем не связан. Его выбрасывает правило, и записи не остаётся. */
export const isStranger = (state: State, packet: Packet) => state === 'new' && !packet.from.startsWith('192.168.')

export function remember(table: readonly Conn[], packet: Packet): Conn[] {
  const state = classify(table, packet)
  if (state === 'invalid' || isStranger(state, packet)) return [...table]
  if (state === 'established') return table.map((conn) => (conn.from === packet.to && conn.to === packet.from ? { ...conn, replied: true } : conn))
  return [...table, { from: packet.from, to: packet.to, replied: false, related: state === 'related' }]
}

export interface Event {
  id: string
  title: string
  /** Что видит роутер. Состояние здесь не называем: его угадывает ученик. */
  text: string
  packet: Packet
  /** Почему состояние именно такое и что с пакетом сделали. */
  why: string
}

const LAPTOP = PLAN.laptopAddress
const SITE = PLAN.siteAddress
const FILES = '198.51.100.30'

export const EVENTS: readonly Event[] = [
  {
    id: 'request',
    title: 'Марина открыла сайт',
    text: 'Ноутбук шлёт первый пакет: «можно поговорить?». В таблице про них ничего нет.',
    packet: { from: `${LAPTOP}:51000`, to: `${SITE}:443`, kind: 'ask' },
    why: 'Разговор только начинается. Начал его свой, роутер пропустил и завёл строку в таблице.',
  },
  {
    id: 'answer',
    title: 'Сайт ответил',
    text: 'Из интернета пришёл пакет «можно». Адреса и порты те же, что в строке таблицы, только наоборот.',
    packet: { from: `${SITE}:443`, to: `${LAPTOP}:51000`, kind: 'reply' },
    why: 'Строка нашлась, значит, это ответ. Он прошёл, хотя пришёл снаружи и никто для него порт не открывал.',
  },
  {
    id: 'ftp',
    title: 'Марина зашла на старый файловый сервер',
    text: 'Ноутбук просит разговор на порту 21. Это FTP: команды идут по одному соединению, а файл приедет по второму.',
    packet: { from: `${LAPTOP}:51044`, to: `${FILES}:21`, kind: 'ask' },
    why: 'Другой сервер и другой порт, значит, и разговор другой. В таблице новая строка.',
  },
  {
    id: 'data',
    title: 'Сервер сам открывает второе соединение',
    text: 'Для файла сервер стучится к ноутбуку с порта 20. Такой строки нет, но о нём договорились в первом разговоре, и роутер это слышал.',
    packet: { from: `${FILES}:20`, to: `${LAPTOP}:51045`, kind: 'ask', expected: true },
    why: 'Новая сессия, но родня уже открытой. Поэтому в правиле для ответов стоят обе галочки: `established` и `related`.',
  },
  {
    id: 'stranger',
    title: 'Кто-то стучится в WinBox',
    text: 'С незнакомого адреса просят разговор на порту 8291 роутера. Никто из своих туда не обращался.',
    packet: { from: `${PLAN.outsideAddress}:40112`, to: `${PLAN.wanAddress}:8291`, kind: 'ask' },
    why: 'Состояние то же, что у первого пакета Марины. Разница в том, откуда он пришёл: начинать разговор снаружи нельзя, и последнее правило его выбросило.',
  },
  {
    id: 'scrap',
    title: 'Пришёл ответ, которого не просили',
    text: 'Пакет говорит «можно, начинай», но никто ни о чём не спрашивал, и в таблице пусто.',
    packet: { from: `${PLAN.outsideAddress}:443`, to: `${PLAN.wanAddress}:52200`, kind: 'reply' },
    why: 'Конец без начала. Такое приходит от сбоев и от тех, кто прощупывает чужие сети. Выбрасывают сразу.',
  },
]
