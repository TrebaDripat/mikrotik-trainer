import { addItem, moveBefore } from '@/core/router/edit'
import { filterRule, GUEST_VLAN } from '@/core/router/presets'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

/** Запрет гостям ходить в офис: последнее правило квеста 6. */
const GUEST_DROP = 'filter:9'

export const ticket: TicketDef = {
  id: 'guest-sees',
  base: 'vlan',
  breakIt: (config) => {
    const allow = filterRule(config, { chain: 'forward', inIfaceId: GUEST_VLAN, action: 'accept', comment: 'internet for guests' })
    return moveBefore(addItem(config, 'filter', allow), 'filter', allow.id, GUEST_DROP)
  },
  known: [
    'Телефон посетителя подключён к Guest-WiFi, адрес у него 192.168.20.254.',
    'В браузере телефона по адресу 192.168.88.50 открывается страница камеры.',
    'Интернет есть у всех, никто ни на что не жалуется.',
    'Месяц назад у гостей пропадал интернет, и кто-то «добавил им правило».',
  ],
  solved: ['guest-isolation'],
  keep: ['router-internet', 'laptop-address', 'laptop-internet', 'camera-address', 'phone-internet', 'outside-camera', 'guest-internet'],
  careless: leftOpen,
  hints: () => [
    'У гостей своя сеть и свой VLAN. Но роутер стоит в обеих сетях и сам переносит пакеты из одной в другую. Кто должен ему запретить?',
    'Открой `IP > Firewall > Filter Rules` и прочитай правила `forward` сверху вниз за пакет гостя, который идёт к камере. Какое подойдёт первым?',
    'Правило `internet for guests` разрешает гостям всё, а запрет стоит ниже и до него дело не доходит. Перетащи `drop` из `vlan20-guest` в `bridge-lan` выше разрешения.',
  ],
  debrief: {
    cause: 'Гостям хотели вернуть интернет и разрешили `forward` из `vlan20-guest` куда угодно. «Куда угодно» — это и офис тоже. Запрет остался на месте, но ниже, а Firewall останавливается на первом совпадении. VLAN сам по себе от этого не спасает: он делит сеть на части, а роутер снова их соединяет.',
    path: [
      'Подключиться самому к Guest-WiFi и открыть 192.168.88.50. Открылось — жалоба верна.',
      '`Filter Rules`: найти первое правило `forward`, под которое подходит гость. Это `accept` без `Out. Interface`.',
      'Поднять запрет выше или сузить разрешение: `Out. Interface` ether1-wan.',
    ],
    prevent: 'В разрешении всегда пиши, куда можно, а не только кому. И раз в месяц проверяй гостевую сеть телефоном: интернет открывается, камера нет. Такую дыру никто не заметит, пока о ней не скажет чужой.',
    lesson: 'between-vlans',
  },
}
