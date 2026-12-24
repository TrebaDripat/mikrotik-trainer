import { MAC, PLAN } from '@/shared/net/plan'
import { FOREIGN_MAC, UNKNOWN_MAC, type FieldId, type NodeId, type Side, type Step } from './scenarios/types'

/** Чтение наклейки: чей это адрес, что поменялось и что значит каждое поле. */

interface Owner {
  node: NodeId
  /** «От кого: ноутбук», «Кому: ноутбуку». */
  from: string
  to: string
}

const OWNER = {
  laptop: { node: 'laptop', from: 'ноутбук', to: 'ноутбуку' },
  camera: { node: 'camera', from: 'камера', to: 'камере' },
  router: { node: 'router', from: 'роутер', to: 'роутеру' },
  provider: { node: 'provider', from: 'провайдер', to: 'провайдеру' },
  dns: { node: 'provider', from: 'сервер имён', to: 'серверу имён' },
  site: { node: 'site', from: 'сайт', to: 'сайту' },
  phone: { node: 'phone', from: 'телефон', to: 'телефону' },
} as const satisfies Record<string, Owner>

const IP_OWNER: Record<string, Owner> = {
  [PLAN.laptopAddress]: OWNER.laptop,
  [PLAN.cameraAddress]: OWNER.camera,
  [PLAN.lanGateway]: OWNER.router,
  [PLAN.wanAddress]: OWNER.router,
  [PLAN.ispGateway]: OWNER.provider,
  [PLAN.ispDns]: OWNER.dns,
  [PLAN.siteAddress]: OWNER.site,
  [PLAN.outsideAddress]: OWNER.phone,
  [PLAN.vpnClient]: OWNER.phone,
}

const MAC_OWNER: Record<string, Owner> = {
  [MAC.laptop]: OWNER.laptop,
  [MAC.camera]: OWNER.camera,
  [MAC.routerLan]: OWNER.router,
  [MAC.routerWan]: OWNER.router,
  [MAC.isp]: OWNER.provider,
}

export const macNode = (mac: string): NodeId | undefined => MAC_OWNER[mac]?.node

const ABOUT_IP: Record<string, string> = {
  '0.0.0.0': 'Своего адреса ещё нет',
  '255.255.255.255': 'Всем в этой сети',
  [PLAN.laptopAddress]: 'Ноутбук, серый адрес',
  [PLAN.cameraAddress]: 'Камера, серый адрес',
  [PLAN.lanGateway]: 'Роутер изнутри',
  [PLAN.wanAddress]: 'Роутер, белый адрес',
  [PLAN.ispDns]: 'Сервер имён',
  [PLAN.siteAddress]: `Сайт ${PLAN.siteName}`,
  [PLAN.outsideAddress]: 'Телефон вне дома',
  [PLAN.vpnClient]: 'Телефон внутри туннеля',
}

const ABOUT_MAC: Record<string, string> = {
  [MAC.laptop]: 'Ноутбук',
  [MAC.camera]: 'Камера',
  [MAC.routerLan]: 'Роутер изнутри',
  [MAC.routerWan]: 'Роутер снаружи',
  [MAC.isp]: 'Провайдер',
  [MAC.broadcast]: 'Каждому в сети',
  [UNKNOWN_MAC]: 'Пустое место на наклейке: надо спросить',
  [FOREIGN_MAC]: 'За провайдером нам их не видно',
}

const ABOUT_PORT: Record<number, string> = {
  53: 'Порт DNS, вопросы об именах',
  67: 'Здесь слушает DHCP-сервер',
  68: 'Здесь ждёт ответа DHCP-клиент',
  80: 'Веб-страница камеры',
  443: 'Вход на сайт, HTTPS',
  8080: 'Дверь, открытая снаружи',
  8291: 'Вход WinBox в сам роутер',
  13231: 'Здесь роутер ждёт WireGuard',
  51820: 'Свой конец туннеля у телефона',
}

const isMac = (mac: string) => mac !== UNKNOWN_MAC && mac !== FOREIGN_MAC

/** Тире не должно повисать в начале строки: перед ним неразрывный пробел. */
export const holdDash = (text: string): string => text.replaceAll(' —', '\u00a0—')

/** Чей на наклейке IP: «ноутбук», «сайту», «всем сразу». У новичка без адреса хозяина узнаём по MAC. */
export function caption(side: Side, role: 'from' | 'to'): string {
  if (side.mac === MAC.broadcast) return 'всем сразу'
  return (IP_OWNER[side.ip] ?? MAC_OWNER[side.mac])?.[role] ?? ''
}

/**
 * Чей на наклейке MAC, если не того же, чей IP: IP сайта, а MAC роутера. Ради этого и есть вся наклейка.
 * MAC ноутбука или камеры рядом с чужим IP бывает только на столе роутера: он остался с прошлого участка.
 */
export function macOwner(side: Side): string | undefined {
  const owner = MAC_OWNER[side.mac]
  return owner && ['router', 'provider'].includes(owner.node) && owner.node !== IP_OWNER[side.ip]?.node ? owner.from : undefined
}

/** MAC словами, если настоящего на наклейке нет. */
export const macText = (mac: string): string => (mac === UNKNOWN_MAC ? 'чей MAC писать?' : mac === FOREIGN_MAC ? 'MAC там свои' : mac)

export interface FieldView {
  id: FieldId
  label: string
  value: string
  kind: 'ip' | 'port' | 'mac' | 'text'
  about: string
  /** Прежнее значение, если поле сменили на этом шаге. */
  was?: string
}

const FIELDS: { id: FieldId; side: 'from' | 'to'; key: keyof Side; label: string }[] = [
  { id: 'fromIp', side: 'from', key: 'ip', label: 'IP' },
  { id: 'fromPort', side: 'from', key: 'port', label: 'порт' },
  { id: 'fromMac', side: 'from', key: 'mac', label: 'MAC' },
  { id: 'toIp', side: 'to', key: 'ip', label: 'IP' },
  { id: 'toPort', side: 'to', key: 'port', label: 'порт' },
  { id: 'toMac', side: 'to', key: 'mac', label: 'MAC' },
]

const read = (step: Step, id: FieldId) => {
  const field = FIELDS.find((item) => item.id === id)!
  return step.parcel[field.side][field.key]
}

/** Шаг, с которого посылка едет дальше. У новой посылки сравнивать не с чем. */
export const continued = (steps: Step[], index: number): Step | undefined => steps.find((step) => step.id === steps[index]?.continues)

/** Какие поля сменили по сравнению с тем шагом, откуда посылка едет дальше. */
export const changedFields = (steps: Step[], index: number): FieldId[] => {
  const step = steps[index]
  const before = continued(steps, index)
  return step && before ? FIELDS.map((field) => field.id).filter((id) => read(step, id) !== read(before, id)) : []
}

function aboutField(side: Side, key: keyof Side): string {
  if (key === 'ip') return ABOUT_IP[side.ip] ?? ''
  if (key === 'mac') return ABOUT_MAC[side.mac] ?? ''
  return side.port === undefined ? '' : (ABOUT_PORT[side.port] ?? 'Случайный, чтобы узнать ответ')
}

/** Все поля наклейки по порядку: для «Осмотра посылки». */
export function inspect(steps: Step[], index: number): FieldView[] {
  const step = steps[index]
  if (!step) return []
  const before = continued(steps, index)
  const changed = changedFields(steps, index)
  return FIELDS.flatMap(({ id, side, key, label }): FieldView[] => {
    const raw = step.parcel[side][key]
    if (raw === undefined) return []
    const text = (value: string | number | undefined) => (key === 'mac' ? macText(String(value)) : String(value))
    return [
      {
        id,
        label,
        value: text(raw),
        kind: key === 'mac' && !isMac(String(raw)) ? 'text' : key,
        about: step.notes?.[id] ?? aboutField(step.parcel[side], key),
        was: before && changed.includes(id) ? text(read(before, id)) : undefined,
      },
    ]
  })
}
