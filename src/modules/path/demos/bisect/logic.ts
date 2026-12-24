/** Дорога до сайта. Каждая проверка говорит: всё до этого звена включительно работает или нет. */
export interface Link {
  id: string
  name: string
  /** Чем проверяют. */
  check: string
  /** Что здесь оказалось сломано. */
  fault: string
}

export const LINKS: readonly Link[] = [
  { id: 'laptop', name: 'Ноутбук', check: 'Сетевая карта включена в Windows', fault: 'сетевую карту отключили в настройках Windows' },
  { id: 'cable', name: 'Кабель', check: 'Лампочка у разъёма горит', fault: 'сломана защёлка, и разъём вышел из гнезда' },
  { id: 'switch', name: 'Свитч', check: 'Ping камеры 192.168.88.50, она на том же свитче', fault: 'свитч завис: лампочки горят, а посылки не идут' },
  { id: 'router', name: 'Роутер', check: 'Ping роутера 192.168.88.1', fault: 'роутер завис после скачка напряжения' },
  { id: 'firewall', name: 'Firewall', check: 'Ping шлюза провайдера 203.0.113.1', fault: 'вчера добавили запрещающее правило и поставили его выше разрешающих' },
  { id: 'isp', name: 'Провайдер', check: 'Ping адреса в интернете 8.8.8.8', fault: 'у провайдера авария, до его первого роутера всё цело' },
  { id: 'dns', name: 'DNS', check: '`nslookup` находит адрес site.example', fault: 'сервер имён не отвечает, а по адресам всё ходит' },
  { id: 'site', name: 'Сайт', check: 'Страница открывается в браузере', fault: 'лежит сам сайт. Чинит его хозяин, а сеть здорова' },
]

/** Звенья, среди которых ещё может быть поломка: с from по to. */
export interface Suspects {
  from: number
  to: number
}

export const EVERYONE: Suspects = { from: 0, to: LINKS.length - 1 }

/** Проверка дошла до звена: до него включительно всё цело, только если поломка дальше. */
export const passes = (at: number, broken: number) => at < broken

export function narrow({ from, to }: Suspects, at: number, broken: number): Suspects {
  return passes(at, broken) ? { from: Math.max(from, at + 1), to } : { from, to: Math.min(to, at) }
}

/** Проверка что-то изменит, только если она делит подозреваемых на две части. */
export const isUseful = ({ from, to }: Suspects, at: number) => at >= from && at < to

export const middle = ({ from, to }: Suspects) => Math.floor((from + to) / 2)

/** Сколько проверок ушло бы, если идти подряд от ноутбука. Последнее звено остаётся само, без проверки. */
export const checksInRow = (broken: number) => Math.min(broken + 1, LINKS.length - 1)

/** Новое место поломки, не то же самое, что было. random - число от 0 до 1. */
export function hide(previous: number, random: number): number {
  const place = Math.floor(random * (LINKS.length - 1))
  return place >= previous ? place + 1 : place
}
