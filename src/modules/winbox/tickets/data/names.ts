import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

export const ticket: TicketDef = {
  id: 'names',
  base: 'vlan',
  breakIt: (config) => ({ ...config, dns: { ...config.dns, allowRemoteRequests: false } }),
  known: [
    'Адрес, маска и шлюз на ноутбуке правильные, DNS-сервер 192.168.88.1.',
    '`ping 8.8.8.8` отвечает за 12 мс.',
    '`ping site.example`: «При проверке связи не удалось обнаружить узел site.example».',
    'Так у всех, даже у гостей.',
  ],
  solved: ['laptop-internet', 'phone-internet', 'guest-internet'],
  keep: ['router-internet', 'laptop-address', 'camera-address', 'outside-camera', 'guest-isolation'],
  careless: leftOpen,
  hints: () => [
    'По цифрам интернет есть, по именам нет. Кто переводит имя сайта в адрес?',
    'У всех компьютеров сервером имён вписан роутер. Он сам имена узнаёт, но согласен ли он отвечать другим?',
    '`IP > DNS`: поставь галочку `Allow Remote Requests` и нажми OK.',
  ],
  debrief: {
    cause: 'С роутера сняли разрешение отвечать на чужие вопросы DNS. Компьютеры спрашивали у него адрес сайта и не получали ничего. Звонок не оборвался, потому что адрес собеседника программа узнала раньше, до поломки.',
    path: [
      'Старое работает, новое не открывается — думаем про имена.',
      '`ping 8.8.8.8` отвечает, `ping site.example` нет. Это почти диагноз.',
      '`Tools > Torch` на `bridge-lan`: устройства стучатся на 192.168.88.1, порт 53, а назад 0 bps.',
      '`IP > DNS`: галочка снята.',
    ],
    prevent: 'Галочка нужна, но с ней роутер отвечает на порту 53 всем подряд. Поэтому рядом в Firewall обязан стоять запрет `input` со стороны провайдера. Снимать галочку «для безопасности» не надо, закрывать надо снаружи.',
    lesson: 'dns',
  },
}
