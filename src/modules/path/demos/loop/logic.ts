/** Два свитча и один или два кабеля между ними. Время идёт шагами: за шаг кадр проходит один кабель. */
export type SwitchId = 'a' | 'b'
export type LinkId = 'main' | 'spare'

export interface Cables {
  /** Основной кабель цел. */
  main: boolean
  /** Второй кабель воткнут. */
  spare: boolean
  rstp: boolean
}

/** Копия крика в кабеле. */
export interface Copy {
  link: LinkId
  to: SwitchId
}

/** Компьютеров у каждого свитча. */
export const HOSTS_PER_SWITCH = 2

/** По каким кабелям сейчас ходят данные. RSTP держит запасной закрытым, пока жив основной. */
export function openLinks({ main, spare, rstp }: Cables): LinkId[] {
  const links: LinkId[] = []
  if (main) links.push('main')
  if (spare && !(rstp && main)) links.push('spare')
  return links
}

export interface Air {
  /** Копии, которые сейчас в кабелях между свитчами. */
  copies: Copy[]
  /** Сколько раз крик уже получили компьютеры. */
  heard: number
}

const other = (id: SwitchId): SwitchId => (id === 'a' ? 'b' : 'a')

/** Компьютер у первого свитча крикнул «всем». Сосед услышал сразу, копии пошли во все открытые кабели. */
export function shout(cables: Cables, air: Air): Air {
  return {
    copies: [...air.copies, ...openLinks(cables).map((link): Copy => ({ link, to: 'b' }))],
    heard: air.heard + HOSTS_PER_SWITCH - 1,
  }
}

/** Свитч отдаёт пришедший крик всем своим компьютерам и во все кабели, кроме того, откуда он пришёл. */
export function step(cables: Cables, air: Air): Air {
  const open = openLinks(cables)
  const arrived = air.copies.filter((copy) => open.includes(copy.link))
  return {
    copies: arrived.flatMap(({ link, to }) => open.filter((one) => one !== link).map((one): Copy => ({ link: one, to: other(to) }))),
    heard: air.heard + arrived.length * HOSTS_PER_SWITCH,
  }
}
