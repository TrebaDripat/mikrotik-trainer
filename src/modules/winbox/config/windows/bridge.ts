import { ifaceById, ifaceName, isIfaceVisible } from '@/core/router/edit'
import { effectiveWifi, ifaceFlags, type RuntimeBridgePort } from '@/core/router/runtime'
import { HOST_IDS, HOSTS } from '@/shared/net/plan'
import type { Ctx, Row, WindowDef } from '../../engine/types'
import { IFACE_COLUMNS, ifaceIcon, ifaceRows, openIface } from './interfaces'

/** Записи из настроек плюс динамические. Порт удалённого интерфейса тоже остаётся: красной строкой unknown. */
function bridgePorts(ctx: Ctx): RuntimeBridgePort[] {
  const own = ctx.config.bridgePorts.filter((port) => {
    const iface = ifaceById(ctx.config, port.ifaceId)
    return !iface || isIfaceVisible(iface, ctx.version)
  })
  return [...own.map((port) => ({ ...port, dynamic: false })), ...ctx.runtime.bridgePorts.filter((port) => port.dynamic)]
}

function portRow(port: RuntimeBridgePort, index: number, ctx: Ctx): Row {
  const iface = ifaceById(ctx.config, port.ifaceId)
  const bridge = ifaceById(ctx.config, port.bridgeId)
  const live = iface !== undefined && bridge !== undefined && !bridge.disabled && ifaceFlags(ctx.config, ctx.runtime, iface).includes('R')
  // Пересылку берёт на себя микросхема свитча, но на домашних моделях только пока выключен VLAN Filtering.
  const offload = iface?.kind === 'ether' && bridge?.kind === 'bridge' && !bridge.vlanFiltering
  return {
    id: port.id,
    flags: port.disabled ? 'X' : `${live ? '' : 'I'}${port.dynamic ? 'D' : ''}${offload ? 'H' : ''}`,
    comment: port.comment,
    disabled: port.disabled,
    invalid: !iface || !bridge,
    icon: ifaceIcon(iface),
    cells: {
      n: String(index),
      iface: ifaceName(ctx.config, port.ifaceId),
      bridge: ifaceName(ctx.config, port.bridgeId),
      horizon: '',
      trusted: 'no',
      priority: '80',
      pathCost: '10',
      role: live && !port.disabled ? 'designated port' : 'disabled port',
      rootPathCost: '',
      pvid: String(port.pvid),
    },
  }
}

/** Кого мост видит на своих портах: чужие устройства и собственные MAC роутера. Имён WinBox здесь не пишет. */
function hostRows(ctx: Ctx): Row[] {
  const devices = HOST_IDS.flatMap((id) => {
    const { portId, vlan, problem } = ctx.runtime.hosts[id]
    const port = ctx.runtime.bridgePorts.find((item) => item.ifaceId === portId && !item.disabled)
    const bridge = port && ifaceById(ctx.config, port.bridgeId)
    if (!port || !bridge || bridge.disabled || problem === 'port-disabled') return []
    return [
      {
        id,
        flags: 'D',
        icon: ifaceIcon(ifaceById(ctx.config, port.ifaceId)),
        cells: { mac: HOSTS[id].mac, vid: vlan === null ? '' : String(vlan), iface: ifaceName(ctx.config, port.ifaceId), bridge: bridge.name },
      },
    ]
  })
  const own = ctx.runtime.bridgePorts.flatMap((port): Row[] => {
    const iface = ifaceById(ctx.config, port.ifaceId)
    const bridge = ifaceById(ctx.config, port.bridgeId)
    if (!iface || iface.disabled || port.disabled || bridge?.kind !== 'bridge' || bridge.disabled) return []
    const live = ifaceFlags(ctx.config, ctx.runtime, iface).includes('R')
    // В v7 номер VLAN точке доступа даёт профиль Datapath, а не PVID порта.
    const tag = iface.kind === 'wifi' ? effectiveWifi(ctx.config, iface).datapath?.vlanId : null
    return live ? [{ id: `local:${iface.id}`, flags: 'DL', icon: ifaceIcon(iface), cells: { mac: iface.mac, vid: bridge.vlanFiltering ? String(tag ?? port.pvid) : '', iface: iface.name, bridge: bridge.name } }] : []
  })
  return [...devices, ...own]
}

const names = (ids: string[], ctx: Ctx) => ids.map((id) => ifaceName(ctx.config, id)).join(', ')

export const bridgeWindow: WindowDef = {
  id: 'bridge',
  title: 'Bridge',
  size: { w: 810, h: 320 },
  about: 'Мост — сетевой удлинитель: все порты, которые в него включены, оказываются в одной сети. Сам мост создают на вкладке Bridge, порты добавляют на вкладке Ports.',
  diff: 'Вкладки одни и те же. Заметнее всего галочка Ingress Filtering: у новых мостов и портов в v6 она снята, в v7 стоит.',
  winbox4: 'Тот же пункт Bridge с теми же вкладками. Вместо синего плюса — кнопка New.',
  tabs: [
    {
      id: 'bridge',
      label: 'Bridge',
      list: {
        collection: 'ifaces',
        add: { dialog: 'bridge' },
        open: openIface,
        columns: IFACE_COLUMNS.filter((column) => column.id !== 'mtu'),
        rows: (ctx) => ifaceRows(ctx, (iface) => iface.kind === 'bridge'),
        buttons: [{ id: 'settings', label: 'Settings', run: { stub: 'Общие настройки всех мостов. Самая известная — Use IP Firewall: пропускать ли трафик внутри моста через обычный firewall. Обычно выключена.' } }],
        empty: 'Пока ни одного моста: каждый порт роутера живёт сам по себе.',
      },
    },
    {
      id: 'ports',
      label: 'Ports',
      diff: 'В v6 порт Wi-Fi добавляют сюда руками. В v7 он появляется сам, с флагом D, если мост указан в WiFi > Datapath.',
      list: {
        collection: 'bridgePorts',
        add: { dialog: 'bridge-port' },
        open: (rowId) => ({ dialog: 'bridge-port', itemId: rowId }),
        columns: [
          { id: 'n', label: '#', width: 30, align: 'right' },
          { id: 'iface', label: 'Interface', width: 110 },
          { id: 'bridge', label: 'Bridge', width: 90 },
          { id: 'horizon', label: 'Horizon', width: 56 },
          { id: 'trusted', label: 'Trusted', width: 54 },
          { id: 'priority', label: 'Priority (hex)', width: 90, align: 'right' },
          { id: 'pathCost', label: 'Path Cost', width: 62, align: 'right' },
          { id: 'role', label: 'Role', width: 100 },
          { id: 'rootPathCost', label: 'Root Path Cost', width: 88, align: 'right' },
          { id: 'pvid', label: 'PVID', width: 46, align: 'right', versions: ['v7'] },
        ],
        rows: (ctx) => bridgePorts(ctx).map((port, index) => portRow(port, index, ctx)),
        empty: 'Пока пусто: мост есть, но в него ничего не воткнуто.',
      },
    },
    {
      id: 'vlans',
      label: 'VLANs',
      diff: 'Порт Wi-Fi с меткой в v6 вписывают в Tagged руками, в v7 драйвер wifi-qcom добавляет его сам. Комментарий added by pvid или added by wifi подсказывает, откуда взялась строка.',
      list: {
        collection: 'bridgeVlans',
        add: { dialog: 'bridge-vlan' },
        open: (rowId) => ({ dialog: 'bridge-vlan', itemId: rowId }),
        columns: [
          { id: 'bridge', label: 'Bridge', width: 100 },
          { id: 'vlanIds', label: 'VLAN IDs', width: 80 },
          { id: 'currentTagged', label: 'Current Tagged', width: 190 },
          { id: 'currentUntagged', label: 'Current Untagged', width: 230 },
        ],
        rows: (ctx) =>
          ctx.runtime.bridgeVlans.map((row) => ({
            id: row.id,
            flags: row.disabled ? 'X' : row.dynamic ? 'D' : '',
            comment: row.comment,
            disabled: row.disabled,
            invalid: !ifaceById(ctx.config, row.bridgeId),
            icon: 'row-vlan',
            cells: { bridge: ifaceName(ctx.config, row.bridgeId), vlanIds: row.vlanIds, currentTagged: names(row.currentTagged, ctx), currentUntagged: names(row.currentUntagged, ctx) },
          })),
        empty: 'Пока пусто: мост на метки не смотрит. Строки появятся, когда впишешь VLAN сам или включишь на мосту VLAN Filtering.',
      },
    },
    { id: 'mstis', label: 'MSTIs', stub: 'Настройки протокола MSTP: свой порядок запасных кабелей для каждой группы VLAN. Нужно в больших сетях.' },
    { id: 'port-mst-overrides', label: 'Port MST Overrides', stub: 'Приоритет и стоимость порта для отдельной группы VLAN в MSTP. Дома не нужно.' },
    { id: 'filters', label: 'Filters', stub: 'Правила внутри моста: кого пускать по MAC-адресу и порту. Не путай с IP > Firewall, там правила для трафика через роутер.' },
    { id: 'nat', label: 'NAT', stub: 'Подмена MAC-адресов внутри моста. К выходу в интернет отношения не имеет: тот NAT лежит в IP > Firewall.' },
    {
      id: 'hosts',
      label: 'Hosts',
      stub: 'D — мост сам запомнил этот MAC, DL — MAC самого роутера. Знаешь MAC из Leases или ARP — здесь увидишь, в какой порт воткнуто устройство.',
      list: {
        columns: [
          { id: 'mac', label: 'MAC Address', width: 140 },
          { id: 'vid', label: 'VID', width: 46, align: 'right' },
          { id: 'iface', label: 'On Interface', width: 110 },
          { id: 'bridge', label: 'Bridge', width: 100 },
        ],
        rows: hostRows,
        empty: 'Здесь мост записывает, на каком порту какой MAC-адрес увидел. Пока записывать некого.',
      },
    },
    { id: 'mdb', label: 'MDB', stub: 'Кто подписан на групповую рассылку, например на телеканалы IPTV. Заполняется, если на мосту включён IGMP Snooping.' },
  ],
}
