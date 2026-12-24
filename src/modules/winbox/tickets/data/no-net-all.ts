import { updateItem } from '@/core/router/edit'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

export const ticket: TicketDef = {
  id: 'no-net-all',
  base: 'vlan',
  breakIt: (config) => updateItem(config, 'dhcpClients', 'dhcp-client:1', { disabled: true }),
  known: [
    'Интернета нет ни у офиса, ни у гостей. Папки и камера внутри работают.',
    'Кабель провайдера на месте, лампочка у первого порта горит.',
    'Провайдер проверил линию и говорит: «Ваш роутер у нас адрес не просит».',
    'Адрес провайдер выдаёт сам, по DHCP, логина и пароля нет.',
  ],
  solved: ['router-internet', 'laptop-internet', 'phone-internet', 'guest-internet', 'outside-camera'],
  keep: ['laptop-address', 'camera-address', 'guest-isolation'],
  careless: leftOpen,
  hints: () => [
    'Внутри всё живо, наружу никто. Значит, смотрим место, где роутер встречается с провайдером.',
    'Есть ли у роутера белый адрес? Открой `IP > Addresses` и поищи строку с буквой D на `ether1-wan`. Кто должен был её получить?',
    '`IP > DHCP Client`: строка на `ether1-wan` серая. Выдели её и нажми синюю галочку, `Status` станет `bound`.',
  ],
  debrief: {
    cause: 'Выключили DHCP Client: это он просит у провайдера адрес. Без него у роутера нет ни белого адреса, ни маршрута 0.0.0.0/0, ни серверов имён. Линия при этом исправна, поэтому провайдер честно отвечает, что у них всё хорошо.',
    path: [
      '`Tools > Ping` до 8.8.8.8: `no route to host`. Роутер сам не знает дороги в интернет.',
      '`Interfaces`: у `ether1-wan` буква R есть, кабель живой.',
      '`IP > Addresses`: белого адреса нет.',
      '`IP > DHCP Client`: запись выключена.',
    ],
    prevent: 'Повесь на запись комментарий «интернет, не выключать». И запиши рядом с роутером, как приходит интернет: по DHCP, с логином или с постоянным адресом. Ночью это сэкономит полчаса.',
    lesson: 'isp-link',
  },
}
