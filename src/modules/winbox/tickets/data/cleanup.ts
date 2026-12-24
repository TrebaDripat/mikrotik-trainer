import { removeItem } from '@/core/router/edit'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { WAN } from '@/core/sim/path'
import { applySrcNat, type Packet } from '@/core/sim/rules'
import { worldOf } from '@/core/sim/world'
import { PLAN } from '@/shared/net/plan'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

/** masquerade без Out. Interface подменяет адрес и тем, кто пришёл снаружи к камере. */
function hidesVisitors(config: RouterConfig, version: RosVersion): boolean {
  const world = worldOf(config, version)
  const { camera } = world.runtime.hosts
  const visitor: Packet = { src: PLAN.outsideAddress, dst: camera.address ?? '', protocol: 'tcp', srcPort: 40512, dstPort: Number(PLAN.forwardInnerPort), inIfaceId: WAN, outIfaceId: camera.serviceIfaceId ?? '', state: 'new', natState: ['dstnat'] }
  return applySrcNat(world, visitor, PLAN.lanGateway).packet.src !== visitor.src
}

export const ticket: TicketDef = {
  id: 'cleanup',
  base: 'vlan',
  breakIt: (config) => removeItem(config, 'nat', 'nat:1'),
  known: [
    'Сайты не открываются ни у кого, ни в офисе, ни у гостей.',
    'Адреса, шлюз и DNS на компьютерах правильные.',
    'Камера из дома открывается как раньше.',
    'Стажёр помнит, что удалил «одно правило без комментария, оно выглядело ненужным». Где именно, не помнит.',
  ],
  solved: ['laptop-internet', 'phone-internet', 'guest-internet'],
  keep: ['router-internet', 'laptop-address', 'camera-address', 'outside-camera', 'guest-isolation'],
  careless: (config, version) =>
    leftOpen(config, version) ??
    (hidesVisitors(config, version) ? 'Правило `masquerade` прячет и тех, кто приходит снаружи: в журнале камеры все гости станут роутером. Поставь в нём `Out. Interface` — `ether1-wan`.' : null),
  hints: () => [
    'Проверь с самого роутера: `Tools > Ping` до 8.8.8.8. Если он в интернет выходит, а люди нет, чего не хватает людям с серыми адресами?',
    'Посмотри, с каким адресом пакеты уезжают к провайдеру: `Tools > Torch` на `ether1-wan`, колонка `Dst.`. Там должен быть белый адрес роутера.',
    '`IP > Firewall > NAT` > «+»: `Chain` srcnat, `Out. Interface` ether1-wan, на вкладке `Action` — masquerade.',
  ],
  debrief: {
    cause: 'Удалили правило `masquerade`. Оно меняло серый адрес компьютера на белый адрес роутера. Без него пакеты уходят в интернет с обратным адресом 192.168.88.254, а на такой адрес там никто не ответит. Сам роутер ходит со своим белым адресом, поэтому у него всё работает.',
    path: [
      '`Tools > Ping` из роутера до 8.8.8.8 отвечает: линия, адрес и маршрут целы.',
      '`IP > Firewall > Connections`: у разговоров в интернет стоит одна буква C. Нет S — ответа не было, нет s — адрес не подменили.',
      '`IP > Firewall > NAT`: осталось только правило для камеры.',
    ],
    prevent: 'Не удаляй непонятное: сначала выключи красным крестиком и подожди день. Выключенное правило возвращается одной галочкой, удалённое — по памяти. И подписывай правила, чтобы следующий человек не гадал.',
    lesson: 'nat',
  },
}
