import type { MapNodeId, ProbeId } from '@/core/sim/types'
import type { RosVersion } from '@/core/router/types'

export type QuestId = 'base' | 'dhcp' | 'nat' | 'forward' | 'wifi' | 'vlan' | 'secure' | 'queue' | 'vpn' | 'care'

export interface QuestInfo {
  id: QuestId
  number: number
  title: string
  /** Что изменится в сети, одной фразой. */
  result: string
  /** Узел мини-схемы, который загорается зелёным после квеста. */
  node: MapNodeId
  /** Проверочные пакеты, которые запускаются сразу после квеста. */
  probes: ProbeId[]
}

export const QUESTS: QuestInfo[] = [
  { id: 'base', number: 1, title: 'База: интернет и локальный мост', result: 'Роутер получает адрес от провайдера, а порты 2–5 становятся одной локальной сетью.', node: 'router', probes: ['router-internet'] },
  { id: 'dhcp', number: 2, title: 'DHCP-сервер и постоянный адрес', result: 'Устройства получают адреса сами, а у камеры адрес всегда один и тот же.', node: 'laptop', probes: ['laptop-address', 'camera-address'] },
  { id: 'nat', number: 3, title: 'Выход в интернет: masquerade', result: 'Ноутбук открывает сайты через белый адрес роутера.', node: 'internet', probes: ['laptop-internet'] },
  { id: 'forward', number: 4, title: 'Проброс порта на камеру', result: 'Камеру видно из интернета по адресу роутера и порту 8080.', node: 'camera', probes: ['outside-camera'] },
  { id: 'wifi', number: 5, title: 'Wi-Fi: пароль, SSID, канал, мост', result: 'Телефон подключается по Wi-Fi и попадает в ту же сеть, что и ноутбук.', node: 'phone', probes: ['phone-internet'] },
  { id: 'vlan', number: 6, title: 'VLAN и гостевой Wi-Fi', result: 'Гости сидят в интернете, но локальную сеть не видят.', node: 'guest', probes: ['guest-internet', 'guest-isolation'] },
  { id: 'secure', number: 7, title: 'Закрыть роутер от чужих', result: 'Вместо admin свой пользователь, лишние службы выключены, а роутер отвечает только своим.', node: 'router', probes: ['router-closed'] },
  { id: 'queue', number: 8, title: 'Скорость для гостей', result: 'Гостям на всех достаётся 10 Мбит/с, и звонки в офисе больше не булькают.', node: 'guest', probes: ['guest-speed'] },
  { id: 'vpn', number: 9, title: 'VPN: сотрудник из дома', result: 'Сотрудник из дома открывает камеру по внутреннему адресу, и ни один порт наружу для неё не нужен.', node: 'camera', probes: ['vpn-camera'] },
  { id: 'care', number: 10, title: 'Копия, часы и обновление', result: 'Настройки сохранены, часы сверяются сами, RouterOS и загрузчик свежие.', node: 'router', probes: ['router-care'] },
]

export const questInfo = (id: QuestId): QuestInfo => QUESTS.find((quest) => quest.id === id) ?? QUESTS[0]!

export type QuestKey = `${QuestId}:${RosVersion}`
export const questKey = (id: QuestId, version: RosVersion): QuestKey => `${id}:${version}`
