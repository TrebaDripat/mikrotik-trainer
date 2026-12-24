import { updateItem } from '@/core/router/edit'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

export const ticket: TicketDef = {
  id: 'guest-no-net',
  base: 'vlan',
  // С 7.16 роутер вписывает мост в Tagged сам, и в нашей v7 такая сеть работала бы.
  versions: ['v6'],
  breakIt: (config) => updateItem(config, 'bridgeVlans', 'bridge-vlan:1', { tagged: ['ether5'] }),
  known: [
    'Роутер старый, на RouterOS v6.',
    'Телефон гостя к Guest-WiFi подключился, а адрес у него 169.254.63.118.',
    'Офисный Wi-Fi и компьютеры работают.',
    'Гостевая сеть живёт во VLAN 20, адреса ей раздаёт отдельный DHCP-сервер на `vlan20-guest`.',
    'Накануне в `Bridge > VLANs` «убирали лишнее».',
  ],
  solved: ['guest-internet', 'guest-isolation'],
  keep: ['router-internet', 'laptop-address', 'laptop-internet', 'camera-address', 'phone-internet', 'outside-camera'],
  careless: leftOpen,
  hints: () => [
    'Пароль подошёл, а адреса нет: по Wi-Fi гость зашёл, но его просьба об адресе до роутера не добралась. Что стоит между ними?',
    'Проверь, что сервер на `vlan20-guest` включён. Если с ним всё хорошо, просьбу теряет мост. Смотри `Bridge > VLANs`, строку с `VLAN IDs` 20.',
    'В `Tagged` у VLAN 20 нет самого моста, а без него кадры гостей не попадают к процессору роутера. Открой строку и добавь `bridge-lan` в `Tagged`.',
  ],
  debrief: {
    cause: 'Мост — это и свитч, и одновременно дверь к самому роутеру. Дверь тоже надо вписать в список: если `bridge-lan` нет в `Tagged` для VLAN 20, кадры гостей ходят между портами, а к роутеру не попадают. DHCP, шлюз и интернет для гостей находятся как раз там. С версии 7.16 роутер обычно вписывает мост сам, а в v6 и ранних v7 это делают руками. Своя запись верна везде.',
    path: [
      '169.254 у гостя, у офиса порядок: ищем только во VLAN 20.',
      '`Tools > IP Scan` на `vlan20-guest`: пусто, роутер гостей не видит.',
      '`Bridge > Hosts`: MAC гостя на месте. До моста он дошёл, до роутера нет.',
      '`Bridge > VLANs`: в `Current Tagged` только `ether5`, моста нет.',
    ],
    prevent: 'Делаешь новый VLAN — проверь три места: порт с нужным номером, мост в `Tagged`, интерфейс VLAN с адресом. А перед чисткой сними копию экрана: список на пять строк легко восстановить по картинке.',
    lesson: 'bridge-vlan',
  },
}
