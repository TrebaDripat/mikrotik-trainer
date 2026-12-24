import { ifaceName } from '@/core/router/edit'
import type { DhcpServer } from '@/core/router/types'
import type { Ctx, WindowDef } from '../../engine/types'
import { leaseById, leaseDetails, makeStatic } from '../dialogs/dhcp-lease'
import { addressOn } from '../dialogs/dhcp-server'
import { masterOf } from '../matcher'

/** Сервер на порту внутри моста RouterOS сохраняет, но не запускает и сам пишет почему. Текст настоящий. */
const serverNote = (server: DhcpServer, ctx: Ctx) => (masterOf(ctx, server.ifaceId) === null ? '' : 'DHCP server can not run on slave interface!')

export const dhcpServerWindow: WindowDef = {
  id: 'dhcp-server',
  title: 'DHCP Server',
  size: { w: 840, h: 320 },
  about: 'Здесь роутер раздаёт устройствам адреса: DHCP — сам сервер, Networks — что он сообщает вместе с адресом, Leases — кому что выдал.',
  diff: 'Окно одинаковое, отличается срок аренды по умолчанию: в v6 десять минут, в свежих v7 полчаса.',
  winbox4: 'То же место: IP > DHCP Server. Кнопки DHCP Setup и Make Static стоят в полосе справа.',
  tabs: [
    {
      id: 'dhcp',
      label: 'DHCP',
      list: {
        collection: 'dhcpServers',
        add: { dialog: 'dhcp-server' },
        open: (rowId) => ({ dialog: 'dhcp-server', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 100 },
          { id: 'iface', label: 'Interface', width: 130 },
          { id: 'relay', label: 'Relay', width: 90 },
          { id: 'leaseTime', label: 'Lease Time', width: 100 },
          { id: 'pool', label: 'Address Pool', width: 120 },
          { id: 'addArp', label: 'Add ARP For Leases', width: 130 },
        ],
        rows: (ctx) =>
          ctx.config.dhcpServers.map((server) => {
            const note = serverNote(server, ctx)
            const invalid = !server.disabled && (note !== '' || addressOn(ctx, server.ifaceId) === undefined)
            return {
              id: server.id,
              flags: server.disabled ? 'X' : invalid ? 'I' : '',
              comment: [server.comment, invalid ? note : ''].filter(Boolean).join('; '),
              disabled: server.disabled,
              invalid,
              icon: 'row-plain',
              cells: {
                name: server.name,
                iface: ifaceName(ctx.config, server.ifaceId),
                relay: '',
                leaseTime: server.leaseTime,
                pool: server.poolId === 'static-only' ? 'static-only' : (ctx.config.pools.find((pool) => pool.id === server.poolId)?.name ?? 'unknown'),
                addArp: 'no',
              },
            }
          }),
        buttons: [
          { id: 'dhcp-config', label: 'DHCP Config', run: { stub: 'Общие настройки для всех DHCP-серверов: как часто записывать журнал аренд на диск, чтобы он пережил перезагрузку.' } },
          { id: 'dhcp-setup', label: 'DHCP Setup', run: { wizard: 'dhcp-setup' }, hint: 'Мастер: задаёт несколько вопросов и сам создаёт сервер, сеть и пул.' },
        ],
        empty: 'Пока пусто: адреса в сети никто не раздаёт. Проще всего начать с кнопки DHCP Setup.',
      },
    },
    {
      id: 'networks',
      label: 'Networks',
      list: {
        collection: 'dhcpNetworks',
        alwaysOn: true,
        add: { dialog: 'dhcp-network' },
        open: (rowId) => ({ dialog: 'dhcp-network', itemId: rowId }),
        columns: [
          { id: 'address', label: 'Address', width: 140 },
          { id: 'gateway', label: 'Gateway', width: 120 },
          { id: 'dnsServers', label: 'DNS Servers', width: 140 },
          { id: 'domain', label: 'Domain', width: 100 },
          { id: 'winsServers', label: 'WINS Servers', width: 110 },
          { id: 'nextServer', label: 'Next Server', width: 100 },
        ],
        rows: (ctx) =>
          ctx.config.dhcpNetworks.map((network) => ({
            id: network.id,
            flags: network.disabled ? 'X' : '',
            comment: network.comment,
            disabled: network.disabled,
            icon: 'row-address',
            cells: { address: network.address, gateway: network.gateway, dnsServers: network.dnsServers, domain: '', winsServers: '', nextServer: '' },
          })),
        empty: 'Здесь лежит то, что устройство узнаёт вместе с адресом: шлюз и DNS. Мастер DHCP Setup добавит строку сам.',
      },
    },
    {
      id: 'leases',
      label: 'Leases',
      list: {
        collection: 'leases',
        add: { dialog: 'dhcp-lease' },
        open: (rowId) => ({ dialog: 'dhcp-lease', itemId: rowId }),
        columns: [
          { id: 'address', label: 'Address', width: 126 },
          { id: 'mac', label: 'MAC Address', width: 122 },
          { id: 'clientId', label: 'Client ID', width: 56 },
          { id: 'server', label: 'Server', width: 54 },
          { id: 'activeAddress', label: 'Active Address', width: 104 },
          { id: 'activeMac', label: 'Active MAC Address', width: 70 },
          { id: 'hostName', label: 'Active Host Name', width: 108 },
          { id: 'expires', label: 'Expires After', width: 82 },
          { id: 'status', label: 'Status', width: 60 },
        ],
        rows: (ctx) =>
          ctx.runtime.leases.map((lease) => {
            const { server, clientId, activeAddress, activeMac, expires } = leaseDetails(ctx, lease)
            return {
              id: lease.id,
              flags: `${lease.disabled ? 'X' : ''}${lease.dynamic ? 'D' : ''}`,
              comment: lease.comment,
              disabled: lease.disabled,
              icon: 'row-lease',
              cells: { address: lease.address, mac: lease.mac, clientId, server, activeAddress, activeMac, hostName: lease.hostName, expires, status: lease.status },
            }
          }),
        refuse: (rowId, operation, ctx) => {
          const lease = leaseById(ctx, rowId)
          if (!lease?.dynamic) return null
          if (operation === 'disable') return `Couldn't disable DHCP Lease <${lease.address}> - can not change dynamic lease (6)`
          // Настоящий RouterOS временную аренду удаляет, а тренажёр выводит её из настроек: она никуда не денется.
          return 'Удалить временную аренду можно, но толку мало: устройство попросит адрес снова, и строка вернётся.'
        },
        buttons: [
          { id: 'make-static', label: 'Make Static', needsRow: true, run: { apply: makeStatic }, hint: 'Закрепить адрес за устройством. Работает с временной арендой, у которой слева буква D.' },
          { id: 'check-status', label: 'Check Status', needsRow: true, run: { stub: 'Перепроверяет адрес, который роутер счёл занятым, и освобождает его, если никто не отвечает.' } },
        ],
        empty: 'Адресов ещё никто не получил. Проверь на вкладке DHCP, что сервер создан и его строка не красная.',
      },
    },
    { id: 'options', label: 'Options', stub: 'Дополнительные сведения, которые можно выдать вместе с адресом. Например, откуда IP-телефону взять настройки.' },
    { id: 'option-sets', label: 'Option Sets', stub: 'Несколько Options, собранных под одним именем.' },
    { id: 'vendor-classes', label: 'Vendor Classes', stub: 'Отдельный пул для устройств определённого вида, например для IP-телефонов одной марки.' },
    { id: 'alerts', label: 'Alerts', stub: 'Сторож: сообщает, если в сети кто-то ещё начал раздавать адреса. Так ловят чужой роутер, воткнутый не тем портом.' },
  ],
}
