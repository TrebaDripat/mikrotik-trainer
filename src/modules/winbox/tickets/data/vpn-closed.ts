import { moveBefore } from '@/core/router/edit'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

/** Запрет «всё со стороны провайдера в роутер» из базовой защиты. */
const ROUTER_DROP = 'filter:4'

export const ticket: TicketDef = {
  id: 'vpn-closed',
  base: 'vpn',
  breakIt: (config) => {
    // Первая дверь для VPN: разрешение в input со стороны провайдера. Запрет встаёт прямо над ней.
    const door = config.filter.find((rule) => rule.chain === 'input' && rule.action === 'accept' && rule.inIfaceId === 'ether1' && rule.protocol !== 'icmp')
    return door ? moveBefore(config, 'filter', ROUTER_DROP, door.id) : config
  },
  known: (version) => [
    'Дома у Марины интернет есть, сайты открываются.',
    version === 'v7'
      ? 'Приложение WireGuard на её ноутбуке пишет, что туннель включён, но получено 0 байт. Ключи прежние.'
      : 'Windows долго пишет «Подключение», потом показывает ошибку. Логин, пароль и общий ключ прежние.',
    'Адрес офиса тот же: 203.0.113.10. Камера через проброс из дома открывается.',
    'В пятницу в роутере «подтянули защиту», список правил стал аккуратнее.',
  ],
  solved: ['vpn-camera'],
  keep: ['router-internet', 'router-closed', 'laptop-address', 'laptop-internet', 'camera-address', 'phone-internet', 'outside-camera', 'guest-internet', 'guest-isolation', 'guest-speed'],
  careless: leftOpen,
  hints: (version) => [
    'Интернет дома есть, офис снаружи виден. Значит, ноутбук стучится, а роутер ему не открывает. Стучится он в сам роутер, а это цепочка `input`.',
    version === 'v7'
      ? 'WireGuard слушает udp, порт 13231. Найди в `IP > Firewall > Filter Rules` правило для этого порта и посмотри, что стоит прямо над ним.'
      : 'L2TP/IPsec нужны udp 500, 4500, 1701 и протокол ipsec-esp. Найди эти правила в `IP > Firewall > Filter Rules` и посмотри, что стоит прямо над ними.',
    'Правило `drop all from WAN to router` стоит выше разрешений для VPN, и до них очередь не доходит. Перетащи запрет под них.',
  ],
  debrief: {
    cause: 'Правила для VPN целы, но оказались под запретом. Запрет «всё со стороны провайдера» срабатывал раньше, и роутер молча выбрасывал пакеты Марины. Проброс на камеру это не задело: он идёт через `forward`, а VPN стучится в сам роутер, в `input`.',
    path: (version) => [
      'В офисе работает, из дома нет: смотрим дверь снаружи, а не камеру.',
      version === 'v7'
        ? '`WireGuard > Peers`, строка Марины: `Last Handshake` на нулях или давно не обновлялся, `Rx` не растёт. Её пакеты до туннеля не доходят, а «включён» в приложении связи не обещает.'
        : '`PPP`, кнопка `L2TP Server`: сервер включён. `Active Connections`: Марины там нет.',
      '`IP > Firewall > Filter Rules`, цепочка `input`: разрешения для VPN ниже `drop`.',
      'Запрет опустили в конец `input`, попросили Марину подключиться ещё раз.',
    ],
    prevent: 'Запрет в каждой цепочке стоит последним. После правки `input` проверяй не только офис, но и вход снаружи: попроси кого-нибудь дома подключиться, пока изменения свежие в памяти.',
    lesson: 'remote-worker',
  },
}
