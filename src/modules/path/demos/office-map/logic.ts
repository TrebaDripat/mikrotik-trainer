import { HOSTS, PLAN } from '@/shared/net/plan'

/** Сеть офиса как схема: кто с кем соединён и что останется, если коробку вынуть. */
export type NodeId = 'internet' | 'ont' | 'router' | 'switch' | 'ap' | 'laptop' | 'printer' | 'camera' | 'phone' | 'guest'

export interface OfficeNode {
  id: NodeId
  name: string
  /** Кто это в предложении «Без интернета: …». */
  inText: string
  what: string
  does: string
  addresses: { label: string; ip: string }[]
  /** Конечное устройство: им пользуются люди. Остальное - дорога между ними. */
  end: boolean
}

export const NODES: readonly OfficeNode[] = [
  { id: 'internet', name: 'Интернет', inText: 'интернет', what: 'Сети провайдеров и сайтов по всему миру, соединённые между собой.', does: 'Отсюда приходят сайты, почта и звонки.', addresses: [], end: false },
  { id: 'ont', name: 'Терминал', inText: 'терминал', what: 'Коробка провайдера на входе в офис, её ещё зовут ONT.', does: 'Превращает свет из оптики в обычный сетевой кабель. Сетью офиса не управляет.', addresses: [], end: false },
  { id: 'router', name: 'Роутер', inText: 'роутер', what: 'Дверь между офисом и интернетом, поэтому у него два адреса.', does: 'Раздаёт адреса, выпускает наружу, не пускает чужих и держит гостей отдельно.', addresses: [{ label: 'внутри', ip: PLAN.lanGateway }, { label: 'снаружи', ip: PLAN.wanAddress }], end: false },
  { id: 'switch', name: 'Свитч', inText: 'свитч', what: 'Коробка с гнёздами, куда сходятся кабели офиса.', does: 'Передаёт данные между соседями и к роутеру. Простому свитчу адрес для этого не нужен.', addresses: [], end: false },
  { id: 'ap', name: 'Точка Wi-Fi', inText: 'точка Wi-Fi', what: 'Переводчик между радио и кабелем.', does: 'Пускает телефоны в сеть по воздуху. Адреса раздаёт не она, а роутер.', addresses: [], end: false },
  { id: 'laptop', name: 'Ноутбук', inText: 'ноутбук Марины', what: 'Рабочий ноутбук Марины, подключён кабелем.', does: 'Ходит на сайты через роутер, печатает на принтер напрямую через свитч.', addresses: [{ label: 'адрес', ip: PLAN.laptopAddress }], end: true },
  { id: 'printer', name: 'Принтер', inText: 'принтер', what: 'Общий принтер в коридоре.', does: 'Ждёт заданий от соседей. Адрес у него постоянный, чтобы его не теряли.', addresses: [{ label: 'адрес', ip: '192.168.88.60' }], end: true },
  { id: 'camera', name: 'Камера', inText: 'камера', what: 'Камера у входа, подключена кабелем.', does: 'Отдаёт картинку охране. Адрес тоже постоянный.', addresses: [{ label: 'адрес', ip: PLAN.cameraAddress }], end: true },
  { id: 'phone', name: 'Телефон', inText: 'телефон сотрудника', what: 'Телефон сотрудника в рабочем Wi-Fi.', does: 'Сидит в той же сети, что и ноутбук, хотя подключён без провода.', addresses: [{ label: 'адрес', ip: '192.168.88.253' }], end: true },
  { id: 'guest', name: 'Гость', inText: 'телефон гостя', what: `${HOSTS.guest.name} в холле, подключён к гостевому Wi-Fi.`, does: 'Интернет у него есть, а соседей не видно нарочно: у гостей своя отдельная сеть.', addresses: [{ label: 'адрес', ip: '192.168.20.254' }], end: true },
]

export const nodeById = (id: NodeId): OfficeNode => NODES.find((node) => node.id === id)!

export const LINKS: readonly { from: NodeId; to: NodeId; radio?: boolean }[] = [
  { from: 'internet', to: 'ont' },
  { from: 'ont', to: 'router' },
  { from: 'router', to: 'switch' },
  { from: 'switch', to: 'ap' },
  { from: 'switch', to: 'laptop' },
  { from: 'switch', to: 'printer' },
  { from: 'switch', to: 'camera' },
  { from: 'ap', to: 'phone', radio: true },
  { from: 'ap', to: 'guest', radio: true },
]

/** До кого можно дойти от устройства, если вынутые коробки не работают. */
export function reachable(from: NodeId, removed: readonly NodeId[]): Set<NodeId> {
  const seen = new Set<NodeId>()
  const queue = removed.includes(from) ? [] : [from]
  while (queue.length > 0) {
    const at = queue.pop()!
    seen.add(at)
    for (const link of LINKS) {
      const next = link.from === at ? link.to : link.to === at ? link.from : null
      if (next && !seen.has(next) && !removed.includes(next)) queue.push(next)
    }
  }
  return seen
}

export interface EndState {
  id: NodeId
  internet: boolean
  neighbours: NodeId[]
}

/** Что осталось у каждого устройства, которое само не вынули. */
export function officeState(removed: readonly NodeId[]): EndState[] {
  const ends = NODES.filter((node) => node.end && !removed.includes(node.id)).map((node) => node.id)
  return ends.map((id) => {
    const paths = reachable(id, removed)
    // Гость в своей отдельной сети: дорога до соседей есть, но роутер его к ним не пускает.
    const neighbours = id === 'guest' ? [] : ends.filter((other) => other !== id && other !== 'guest' && paths.has(other))
    return { id, internet: paths.has('internet'), neighbours }
  })
}
