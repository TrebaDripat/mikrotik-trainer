/** Договор между квестами WinBox и живой мини-схемой: какие узлы есть и что проверяет каждый пакет. */
export type MapNodeId = 'internet' | 'router' | 'laptop' | 'camera' | 'phone' | 'guest'

export type ProbeId =
  /** Роутер сам выходит в интернет. */
  | 'router-internet'
  /** Ноутбук получил адрес по DHCP. */
  | 'laptop-address'
  /** Камера получила закреплённый адрес. */
  | 'camera-address'
  /** Ноутбук открывает сайт и получает ответ. */
  | 'laptop-internet'
  /** Телефон из мобильного интернета попадает на камеру через проброс порта. */
  | 'outside-camera'
  /** Телефон по домашнему Wi-Fi открывает сайт. */
  | 'phone-internet'
  /** Гость по гостевому Wi-Fi открывает сайт. */
  | 'guest-internet'
  /** Гость НЕ может открыть ноутбук и камеру: успех - это когда пакет остановлен. */
  | 'guest-isolation'
  /** Чужой снаружи не достаёт ни до одной службы роутера, а свой из локальной сети входит в WinBox. */
  | 'router-closed'
  /** Скорость гостей ограничена очередью, и очередь правда работает. */
  | 'guest-speed'
  /** Сотрудник из дома через VPN открывает камеру по её внутреннему адресу. */
  | 'vpn-camera'
  /** Есть свежая копия настроек, часы сверяются по сети, RouterOS и загрузчик обновлены. */
  | 'router-care'

export interface ProbeHop {
  node: MapNodeId
  /** Что произошло на этом узле, простыми словами. */
  note: string
  ok: boolean
}

export interface ProbeResult {
  id: ProbeId
  ok: boolean
  /** Путь по порядку; если пакет остановлен, последний элемент - место обрыва. */
  hops: ProbeHop[]
  stoppedAt: MapNodeId | null
  /** Одно предложение с итогом. */
  summary: string
  /** Куда идти в WinBox, если не получилось. */
  fix: string | null
}
