import type { WbRow } from './types'

export interface FlagRow {
  letter: string
  word: string
  text: string
  /** Как строка с таким флагом выглядит в списке. */
  sample: WbRow
}

/** Флаги первой колонки в любых списках WinBox. */
export const FLAGS: FlagRow[] = [
  { letter: 'X', word: 'disabled', text: 'Выключено, строка серая. Вернуть — синяя галочка.', sample: { flags: 'X', cells: ['ether4'], look: 'disabled' } },
  { letter: 'I', word: 'invalid / inactive', text: 'В `DHCP Server`, `Addresses` и `Firewall` это invalid: запись есть, но работать не может, строка обычно красная. В `Bridge > Ports`, в `WiFi` и в маршрутах v7 это inactive: просто сейчас не работает, например в порт не воткнут кабель.', sample: { flags: 'I', cells: ['dhcp1'], look: 'invalid' } },
  { letter: 'R', word: 'running', text: 'Связь есть: кабель воткнут, сосед отвечает. Нет `R` — начни с кабеля.', sample: { flags: 'R', cells: ['ether1-wan'] } },
  { letter: 'S', word: 'slave', text: 'Порт входит в мост. IP-адрес и DHCP-сервер ставят на мост, а не на такой порт. В маршрутах v6 та же буква значит static.', sample: { flags: 'RS', cells: ['ether2'] } },
  { letter: 'D', word: 'dynamic', text: 'Появилось само и само пропадёт: аренда DHCP, адрес от провайдера, порт Wi-Fi в v7. Руками такую строку не правят.', sample: { flags: 'D', cells: ['192.168.88.254'] } },
  { letter: 'A', word: 'active', text: 'Маршрут работает, пакеты идут по нему. Без `A` он просто записан.', sample: { flags: 'DAS', cells: ['0.0.0.0/0'] } },
  { letter: 'H', word: 'hw-offload', text: 'Порты моста соединяет микросхема, процессор отдыхает. После `VLAN Filtering` буква может пропасть: это медленнее, но не поломка.', sample: { flags: 'H', cells: ['ether3'] } },
]

export interface RouteFlagRow {
  v6: string
  v7: string
  text: string
}

/** Флаги в IP > Routes. В v7 большие буквы - состояние, маленькая - откуда маршрут взялся. */
export const ROUTE_FLAGS: RouteFlagRow[] = [
  { v6: 'DAC', v7: 'DAc', text: 'Сеть, в которой стоит сам роутер. Появляется вместе с его адресом.' },
  { v6: 'DAS', v7: 'DAd', text: 'Дорога в интернет, которую выдал провайдер по DHCP.' },
  { v6: 'AS', v7: 'As', text: 'Вписан руками и работает.' },
  { v6: 'S', v7: 'Is', text: 'Вписан руками, но не работает: до шлюза не достать.' },
  { v6: 'S', v7: 's', text: 'Вписан руками и ждёт: в ту же сеть уже ведёт маршрут с меньшим `Distance`.' },
]
