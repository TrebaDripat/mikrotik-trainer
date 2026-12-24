import { hostOf, TRUNK_PORT, type Flight, type HostKey, type VlanId } from '../logic/vlan'

export const HOST_NAMES: Record<HostKey, string> = {
  accountant: 'ПК бухгалтера',
  director: 'ПК директора',
  guestLaptop: 'Ноутбук гостя',
  server: 'Сервер офиса',
  guestAp: 'Гостевая точка',
}

export const VLAN_NAMES: Record<VlanId, string> = { 10: 'Офис', 20: 'Гости' }

const COLOUR: Record<VlanId, { what: string; whom: string; port: string }> = {
  10: { what: 'синяя', whom: 'синюю', port: 'синий' },
  20: { what: 'оранжевая', whom: 'оранжевую', port: 'оранжевый' },
}

export interface StepText {
  title: string
  text: string
}

/** Что происходит с пакетом на шаге index. */
export function stepText(flight: Flight, index: number): StepText {
  const step = flight.steps[index]!
  const from = hostOf(flight.from)
  const to = hostOf(flight.to)
  const colour = COLOUR[flight.tag]
  switch (step.event) {
    case 'leave':
      return { title: 'Без наклейки', text: `${HOST_NAMES[flight.from]}: обычный пакет без наклейки. Про VLAN устройство ничего не знает.` }
    case 'tag':
      return { title: `Порт клеит VLAN ${flight.tag}`, text: `Порт ${from.port} клеит ${colour.whom} наклейку (VLAN Tag): у него PVID ${flight.tag}.` }
    case 'trunk':
      return { title: 'Едет с наклейкой', text: 'По кабелю между свитчами пакет идёт с наклейкой. По ней второй свитч поймёт, чей он.' }
    case 'untag':
      return {
        title: 'Порт снимает наклейку',
        text: `Порт ${to.port} того же цвета: снимает наклейку и отдаёт пакет устройству.${from.side === to.side ? ' Кабель между свитчами не понадобился.' : ''}`,
      }
    case 'arrive':
      return { title: 'Доставлен', text: `${HOST_NAMES[flight.to]}: пришёл обычный пакет, будто наклейки и не было.` }
    case 'not-allowed':
      return { title: 'Обрыв на кабеле', text: `Порт ${TRUNK_PORT} не пускает VLAN ${flight.tag} в кабель. В WinBox это значит: в строке ${flight.tag} нет ${TRUNK_PORT} в Tagged.` }
    case 'wrong-colour':
      return {
        title: 'Чужой цвет',
        text: `Наклейка ${colour.what}, а порт ${to.port} — ${COLOUR[flight.tag === 10 ? 20 : 10].port}. Свитч отдаёт пакет только в порты своего цвета. Чтобы связать разные VLAN, нужен роутер.`,
      }
  }
}

const ALL_TITLES = ['Без наклеек', 'Порты клеят цвета', 'Едут по кабелю', 'Наклейки сняты', 'Кто дошёл']
export const ALL_STEPS = ALL_TITLES.length

/** «Пустить всех сразу»: общий рассказ про три пакета. */
export function allText(flights: Flight[], index: number): StepText {
  const title = ALL_TITLES[index]!
  if (index === 0) return { title, text: 'Все трое отправили по пакету одновременно.' }
  if (index === 1) return { title, text: 'Каждый порт клеит на пакет свой цвет.' }
  if (index === 2) {
    const colours = new Set(flights.filter((flight) => flight.steps[2]?.event === 'trunk').map((flight) => flight.tag))
    if (colours.size === 2) return { title, text: 'Кабель один, а едут по нему сразу два цвета. Рядом, но не смешиваются.' }
    return { title, text: colours.size === 1 ? 'Сейчас по кабелю едет только один цвет.' : 'В кабель не попал никто: обе галочки сняты.' }
  }
  if (index === 3) return { title, text: 'На выходе порт своего цвета снимает наклейку. Чужой порт пакет не берёт.' }
  const lost = flights.filter((flight) => flight.outcome !== 'delivered')
  const why = lost.map((flight) => `${HOST_NAMES[flight.from]} не достучался: ${flight.outcome === 'blocked' ? `кабель не пускает VLAN ${flight.tag}` : 'у порта получателя другой цвет'}.`)
  return { title, text: [`Дошли ${flights.length - lost.length} из ${flights.length}.`, ...why].join(' ') }
}

export const WINBOX_RULE: { term: string; text: string }[] = [
  { term: 'Untagged', text: 'это Access: порт для обычного устройства, пакеты без наклейки.' },
  { term: 'Tagged', text: 'это Trunk: кабель к другому свитчу, пакеты с наклейкой.' },
  { term: 'PVID', text: 'какую наклейку клеить тому, кто пришёл без неё.' },
]

export const WINBOX_NOTES = [
  'Всё это действует, только когда на мосту включён VLAN Filtering.',
  'В v6 ищи PVID в свойствах порта, на вкладке VLAN.',
  'Здесь MikroTik — простой свитч. Когда он сам раздаёт адреса в VLAN, в Tagged добавляют и мост.',
]

export const VLAN_PLAIN = 'VLAN — это цвет, а не отдельный кабель. Порт клеит наклейку на входе и снимает на выходе. Синие видят только синих, оранжевые — только оранжевых.'
