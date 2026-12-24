import { addItem, updateItem } from '@/core/router/edit'
import { BRIDGE } from '@/core/router/presets'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { runtimeOf } from '@/core/router/runtime'
import { parseIp, parseRanges } from '@/shared/net/ip'
import { MAC } from '@/shared/net/plan'
import { leftOpen } from '../careless'
import type { TicketDef } from '../types'

/** За кем закреплены адреса в узком пуле. Телефон среди них: поэтому у него всё работает. */
const RESERVED = [
  ['192.168.88.100', 'AC:DE:48:10:00:01', 'Olga, accounting'],
  ['192.168.88.101', 'AC:DE:48:10:00:02', 'Petro, sales'],
  ['192.168.88.102', 'AC:DE:48:10:00:03', 'Iryna, sales'],
  ['192.168.88.103', 'AC:DE:48:10:00:04', 'printer'],
  ['192.168.88.104', 'AC:DE:48:10:00:05', 'director'],
  ['192.168.88.105', MAC.phone, 'phone'],
] as const

/** Сколько адресов осталось для следующего новичка. */
function freeAddresses(config: RouterConfig, version: RosVersion): number {
  const { leases } = runtimeOf(config, version)
  const server = config.dhcpServers.find((item) => item.ifaceId === BRIDGE)
  const ranges = parseRanges(config.pools.find((pool) => pool.id === server?.poolId)?.ranges ?? '') ?? []
  const inPool = (ip: number) => ranges.some(({ from, to }) => from <= ip && ip <= to)
  const busy = new Set(leases.filter((lease) => !lease.disabled).map((lease) => parseIp(lease.address) ?? 0))
  return ranges.reduce((sum, { from, to }) => sum + to - from + 1, 0) - [...busy].filter(inPool).length
}

export const ticket: TicketDef = {
  id: 'pool-empty',
  base: 'vlan',
  breakIt: (config) => {
    const next = updateItem(config, 'pools', 'pool:1', { ranges: '192.168.88.100-192.168.88.105' })
    return RESERVED.reduce((sum, [address, mac, comment], index) => addItem(sum, 'leases', { id: `lease:${index + 2}`, address, mac, serverId: 'dhcp:1', disabled: false, comment }), next)
  },
  known: [
    'На новом ноутбуке адрес 169.254.17.34, шлюза нет. На `ipconfig /renew` он отвечает, что не удаётся связаться с DHCP-сервером.',
    'Тот же ноутбук через телефон в интернет выходит.',
    'Телефоны и камера в офисе работают как всегда.',
    'Прошлый админ закреплял адрес за каждым сотрудником и говорил, что «лишние адреса ни к чему».',
  ],
  solved: ['laptop-address', 'laptop-internet'],
  keep: ['router-internet', 'camera-address', 'phone-internet', 'outside-camera', 'guest-internet', 'guest-isolation'],
  careless: (config, version) => leftOpen(config, version) ?? (freeAddresses(config, version) < 1 ? 'Новичку адрес достался последним. Завтра придёт ещё один человек, и заявка повторится. Расширь диапазон в `IP > Pool` с запасом.' : null),
  hints: () => [
    'Ноутбук цел: через телефон он работает. Адреса у него нет, а у старых сотрудников есть. Что могло кончиться?',
    'Открой `Log` и поищи красную строку. Потом сравни `IP > Pool` и список `IP > DHCP Server > Leases`.',
    'В пуле `dhcp_pool0` шесть адресов, и все шесть закреплены. `IP > Pool`: открой его и впиши в `Addresses` диапазон пошире, например 192.168.88.100-192.168.88.254.',
  ],
  debrief: {
    cause: 'Диапазон адресов сузили до шести штук, и все шесть записали за сотрудниками. Седьмому отдавать нечего. Сервер при этом включён и исправен, поэтому снаружи кажется, что виноват ноутбук.',
    path: [
      'У старых работает, у новенького 169.254 — первым делом свободные адреса.',
      '`Log`: красная строка `pool <dhcp_pool0> is empty`. Роутер сам назвал причину.',
      '`IP > Pool` рядом с `Leases`: шесть адресов, шесть хозяев.',
      'Расширили диапазон, на ноутбуке выключили и включили сеть — адрес пришёл.',
    ],
    prevent: 'Считай людей с запасом: у каждого ещё телефон, а к ним принтеры и гости. Адреса навсегда нужны камерам, принтерам и серверам, а ноутбукам хватит временных.',
    lesson: 'address-plan',
  },
}
