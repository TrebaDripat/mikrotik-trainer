import { updateItem } from '@/core/router/edit'
import { runtimeOf } from '@/core/router/runtime'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { inCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

/** Очередь, под которую попал ноутбук офиса. */
function officeLimited(config: RouterConfig, version: RosVersion): boolean {
  const { address, serviceIfaceId } = runtimeOf(config, version).hosts.laptop
  return config.queues.some((queue) => !queue.disabled && (queue.target === serviceIfaceId || inCidr(address ?? '', queue.target)))
}

export const ticket: TicketDef = {
  id: 'guests-eat',
  base: 'queue',
  breakIt: (config) => updateItem(config, 'queues', 'queue:1', { target: PLAN.lanNetwork }),
  known: [
    'Утром звонки чистые, к обеду, когда в холле люди, пропадают слова.',
    'Проверка скорости с телефона гостя показывает почти 50 Мбит/с, это весь канал офиса.',
    'Ограничение для гостей в роутере есть: очередь `guests` на 10M.',
    'Сеть офиса 192.168.88.0/24, сеть гостей 192.168.20.0/24.',
  ],
  solved: ['guest-speed'],
  keep: ['router-internet', 'router-closed', 'laptop-address', 'laptop-internet', 'camera-address', 'phone-internet', 'outside-camera', 'guest-internet', 'guest-isolation'],
  careless: (config, version) =>
    leftOpen(config, version) ?? (officeLimited(config, version) ? 'Гостей теперь держит очередь, но офис тоже: одна из очередей всё ещё смотрит на 192.168.88.0/24. Её `Target` исправь или выключи её.' : null),
  hints: () => [
    'Сначала посмотри, кто на самом деле занимает канал: `Tools > Torch` на `vlan20-guest`, колонка `Tx Rate`.',
    'Гости качают больше, чем им разрешено. Очередь есть, она включена, лимит верный. Кого она держит? Открой `Queues` и прочитай `Target`.',
    '`Queues > Simple Queues`, `guests`: в `Target` стоит сеть офиса 192.168.88.0/24. Впиши 192.168.20.0/24.',
  ],
  debrief: {
    cause: 'Очередь называлась `guests`, а в `Target` у неё стояла сеть офиса. Выходило наоборот: десять мегабит делил между собой офис, а гости брали всё, что осталось. Имя записи ни на что не влияет, роутер смотрит только на `Target`.',
    path: [
      '`Tools > Torch` на `vlan20-guest`: один телефон качает 48 Mbps при лимите 10M. Лимит на него не действует.',
      '`Queues > Simple Queues`: читаем `Target`, а не название.',
      'Исправили сеть, в Torch скорость гостя упала ниже 10 Mbps.',
    ],
    prevent: 'Поставил лимит — проверь его с той стороны, которую ограничиваешь: подключись к гостевому Wi-Fi и измерь скорость. Заодно измерь её в офисе, она не должна измениться.',
    lesson: 'speed-limit',
  },
}
