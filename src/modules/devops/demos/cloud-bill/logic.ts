import { plural } from '@/shared/plural'

/** Счёт за учебный стенд. Монета условная: столько стоят сутки самой маленькой машины, остальное считано от неё. */
export type ThingId = 'vm' | 'disk' | 'address' | 'nat' | 'balancer' | 'db' | 'cluster'
/** Чем кончился вечер: стенд забыли, выключили машину или снесли всё. */
export type Evening = 'forget' | 'stop' | 'destroy'

export interface Thing {
  id: ThingId
  name: string
  note: string
  perDay: number
  /** Почему за это берут, хотя пользы никакой. */
  why: string
}
export const THINGS: readonly Thing[] = [
  { id: 'vm', name: 'Машина', note: 'самая маленькая', perDay: 1, why: 'Она тикает, даже когда на ней ничего не запущено.' },
  { id: 'disk', name: 'Диск машины', note: 'живёт отдельно от неё', perDay: 0.1, why: 'Он дешёвый, зато и забывают его чаще всего.' },
  { id: 'address', name: 'Внешний адрес', note: 'закреплён за тобой', perDay: 0.5, why: 'Таких адресов на всех не хватает, поэтому берут и за тот, что лежит без дела.' },
  { id: 'nat', name: 'NAT-шлюз', note: 'выход для закрытой подсети', perDay: 4.5, why: 'Он берёт за каждый час, даже если через него не прошло ни байта.' },
  { id: 'balancer', name: 'Балансировщик', note: 'ждёт покупателей', perDay: 2, why: 'Он берёт за то, что стоит на входе, даже если раздавать запросы некому.' },
  { id: 'db', name: 'Управляемая база', note: 'пустая', perDay: 2, why: 'Она работает круглые сутки, есть в ней заказы или нет.' },
  { id: 'cluster', name: 'Кластер Kubernetes', note: 'без единого пода', perDay: 10, why: 'За его управляющую часть платят по часам, даже если внутри пусто.' },
]

export const MAX_DAYS = 60
/** Сам вечер, три часа, оплачен в любом случае. */
const EVENING_DAYS = 3 / 24

export interface Stand {
  things: readonly ThingId[]
  evening: Evening
  /** Сколько дней о стенде не вспоминали. */
  days: number
}

export function costOf({ perDay, id }: Thing, { things, evening, days }: Stand): number {
  if (!things.includes(id)) return 0
  const ticking = evening === 'forget' || (evening === 'stop' && id !== 'vm')
  return perDay * (EVENING_DAYS + (ticking ? days : 0))
}
export const totalOf = (stand: Stand) => THINGS.reduce((sum, thing) => sum + costOf(thing, stand), 0)

/** Кто взял больше всех. null - стенд пустой. */
export function topOf(stand: Stand): Thing | null {
  const present = THINGS.filter(({ id }) => stand.things.includes(id))
  return present.reduce<Thing | null>((top, thing) => (top && costOf(top, stand) >= costOf(thing, stand) ? top : thing), null)
}

/** Доля полосы: полная - самая дорогая вещь стенда, забытая на все два месяца. Так видно и кто больше, и как копится. */
export function shareOf(thing: Thing, stand: Stand): number {
  const dearest = Math.max(...THINGS.filter(({ id }) => stand.things.includes(id)).map(({ perDay }) => perDay), 0)
  return dearest === 0 ? 0 : Math.min(1, costOf(thing, stand) / (dearest * MAX_DAYS))
}

/** 0,01, 0,4 и 214: дробь нужна, только пока число маленькое. Ноль пишем, когда не берут ничего. */
export const coins = (value: number) => (value >= 10 ? String(Math.round(value)) : value.toFixed(value < 0.1 ? 2 : 1).replace('.', ',').replace(/,0+$/, ''))

/** «0,4 монеты», «3 монеты», «214 монет»: слово идёт за тем числом, которое видно на экране. */
export function coinsWord(value: number): string {
  const shown = coins(value)
  return shown.includes(',') ? 'монеты' : plural(Number(shown), 'монета', 'монеты', 'монет')
}

export function verdict(stand: Stand): string {
  const top = topOf(stand)
  if (!top) return 'Стенд пустой, и счёт пустой. Отметь что-нибудь в списке.'
  if (stand.evening === 'destroy') return 'Стенд прожил три часа, и сколько бы дней ни прошло, счёт больше не растёт. Описание осталось в Git, завтра он поднимется заново.'
  // Выключенная машина обходит остальных, только когда кроме неё почти ничего нет. Сказать «она тикает» здесь нельзя.
  if (stand.evening === 'stop' && top.id === 'vm') return 'Машина выключена, и её счётчик встал. Дороже всего пока вышел сам вечер, когда она работала.'
  const start = stand.evening === 'forget' ? 'О стенде забыли, и тикает всё, что в нём есть.' : stand.things.includes('vm') ? 'Машина выключена и молчит, остальное об этом не знает.' : 'Выключать нечего, а остальное тикает.'
  return `${start} Больше всех берёт ${top.name.replace(/^[А-Я](?=[а-я])/, (letter) => letter.toLowerCase())}. ${top.why}`
}
