import { ifaceById, ifaceName, visibleIfaces } from '@/core/router/edit'
import { ifaceFlags } from '@/core/router/runtime'
import type { Iface } from '@/core/router/types'
import type { ColumnDef, Ctx, Row, WbIcon, WindowDef } from '../../engine/types'
import { wlanType } from '../dialogs/wlan'
import { nameOf } from '../records'

/** Чем виды интерфейсов отличаются в списке. L2 MTU - обычные значения домашних моделей. */
export const IFACE_KIND: Record<Iface['kind'], { type: string; icon: WbIcon; l2mtu: string; dialog: string }> = {
  ether: { type: 'Ethernet', icon: 'row-ether', l2mtu: '1598', dialog: 'ether' },
  bridge: { type: 'Bridge', icon: 'row-bridge', l2mtu: '1598', dialog: 'bridge' },
  vlan: { type: 'VLAN', icon: 'row-vlan', l2mtu: '1594', dialog: 'vlan' },
  wlan: { type: 'Wireless', icon: 'row-wifi', l2mtu: '1600', dialog: 'wlan' },
  wifi: { type: 'WiFi', icon: 'row-wifi', l2mtu: '1560', dialog: 'wifi-interface' },
  wireguard: { type: 'WireGuard', icon: 'row-plain', l2mtu: '', dialog: 'wireguard' },
}

export const ifaceIcon = (iface: Iface | undefined): WbIcon => (iface ? IFACE_KIND[iface.kind].icon : 'row-plain')

export const IFACE_COLUMNS: ColumnDef[] = [
  { id: 'name', label: 'Name', width: 130 },
  { id: 'type', label: 'Type', width: 90 },
  { id: 'mtu', label: 'Actual MTU', width: 74, align: 'right' },
  { id: 'l2mtu', label: 'L2 MTU', width: 58, align: 'right' },
  { id: 'tx', label: 'Tx', width: 68, align: 'right' },
  { id: 'rx', label: 'Rx', width: 68, align: 'right' },
  { id: 'txPackets', label: 'Tx Packet (p/s)', width: 94, align: 'right' },
  { id: 'rxPackets', label: 'Rx Packet (p/s)', width: 94, align: 'right' },
]

/** Строки списка интерфейсов по алфавиту. Нужны ещё окну Bridge. */
export function ifaceRows(ctx: Ctx, keep: (iface: Iface) => boolean = () => true): Row[] {
  return visibleIfaces(ctx.config, ctx.version)
    .filter(keep)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
    .map((iface) => ({
      id: iface.id,
      flags: ifaceFlags(ctx.config, ctx.runtime, iface),
      comment: iface.comment,
      disabled: iface.disabled,
      invalid: iface.kind === 'vlan' && !ifaceById(ctx.config, iface.parentId),
      icon: IFACE_KIND[iface.kind].icon,
      cells: {
        name: iface.name,
        type: iface.kind === 'wlan' ? wlanType(iface) : IFACE_KIND[iface.kind].type,
        mtu: iface.kind === 'wireguard' ? String(iface.mtu) : '1500',
        l2mtu: IFACE_KIND[iface.kind].l2mtu,
        tx: '0 bps',
        rx: '0 bps',
        txPackets: '0',
        rxPackets: '0',
        ...(iface.kind === 'vlan' ? { vlanId: String(iface.vlanId), parent: ifaceName(ctx.config, iface.parentId) } : {}),
      },
    }))
}

/** У каждого вида интерфейса свой диалог. */
export function openIface(rowId: string, ctx: Ctx): { dialog: string; itemId: string } | null {
  const iface = ifaceById(ctx.config, rowId)
  return iface ? { dialog: IFACE_KIND[iface.kind].dialog, itemId: rowId } : null
}

/** Гнездо и радио впаяны в роутер: выключить можно, удалить нет. */
export function refuseIface(rowId: string, operation: 'remove' | 'disable', ctx: Ctx): string | null {
  const iface = ifaceById(ctx.config, rowId)
  const physical = iface?.kind === 'ether' || ((iface?.kind === 'wlan' || iface?.kind === 'wifi') && iface.masterId === null)
  return operation === 'remove' && physical ? `Couldn't remove Interface <${iface.name}> - can not remove physical interface (6)` : null
}

const EOIP = 'Виртуальный кабель между двумя MikroTik через интернет: сети на обоих концах становятся одной.'
const IPIP = 'Простой туннель между двумя роутерами. Сам ничего не шифрует.'
const GRE = 'Туннель между роутерами, который понимает и чужое оборудование. Сам не шифрует, поэтому его часто прячут внутрь IPsec.'
const VRRP = 'Два роутера делят один адрес шлюза: первый сломался — отвечает второй.'
const BONDING = 'Несколько кабелей работают как один: оборвался первый — связь держится на втором.'

export const interfacesWindow: WindowDef = {
  id: 'interfaces',
  title: 'Interface List',
  size: { w: 760, h: 330 },
  about: 'Все интерфейсы роутера: гнёзда ether, Wi-Fi и виртуальные — мосты и VLAN. Буквы слева: R — работает, S — отдан мосту, X — выключен.',
  diff: 'Wi-Fi в v6 — это wlan1 и wlan2, в v7 с новым драйвером — wifi1 и wifi2. Вкладок VXLAN и VRF в v6 нет.',
  winbox4: 'Тот же пункт Interfaces. Вместо синего плюса — кнопка New, вместо цветных значков — слова Enable, Disable, Remove.',
  tabs: [
    {
      id: 'interface',
      label: 'Interface',
      list: {
        collection: 'ifaces',
        columns: IFACE_COLUMNS,
        rows: (ctx) => ifaceRows(ctx),
        open: openIface,
        refuse: refuseIface,
        add: {
          menu: [
            { id: 'vlan', label: 'VLAN', run: { dialog: 'vlan' } },
            { id: 'vrrp', label: 'VRRP', run: { stub: VRRP } },
            { id: 'bonding', label: 'Bonding', run: { stub: BONDING } },
            { id: 'bridge', label: 'Bridge', run: { dialog: 'bridge' } },
            { id: 'eoip', label: 'EoIP Tunnel', run: { stub: EOIP } },
            { id: 'ip-tunnel', label: 'IP Tunnel', run: { stub: IPIP } },
            { id: 'gre', label: 'GRE Tunnel', run: { stub: GRE } },
            { id: 'pppoe-client', label: 'PPPoE Client', run: { stub: 'Если провайдер выдал логин и пароль, интернет чаще всего включают здесь, а не через DHCP Client.' } },
            { id: 'wireguard', label: 'WireGuard', versions: ['v7'], run: { dialog: 'wireguard' } },
            { id: 'l2tp-client', label: 'L2TP Client', run: { stub: 'Вход в чужую сеть по логину и паролю: VPN в офис или подключение у некоторых провайдеров.' } },
          ],
        },
        buttons: [
          { id: 'detect-internet', label: 'Detect Internet', run: { stub: 'Роутер сам ищет, на каком порту есть интернет. Когда всё настроено руками, эту функцию обычно не включают.' } },
        ],
      },
    },
    {
      id: 'interface-list',
      label: 'Interface List',
      list: {
        collection: 'ifaceListMembers',
        add: { dialog: 'iface-list-member' },
        open: (rowId) => ({ dialog: 'iface-list-member', itemId: rowId }),
        columns: [
          { id: 'list', label: 'List', width: 140 },
          { id: 'iface', label: 'Interface', width: 160 },
        ],
        rows: ({ config }) =>
          config.ifaceListMembers.map((member) => ({
            id: member.id,
            flags: member.disabled ? 'X' : '',
            comment: member.comment,
            disabled: member.disabled,
            invalid: !config.ifaceLists.some((list) => list.id === member.listId) || !ifaceById(config, member.ifaceId),
            icon: ifaceIcon(ifaceById(config, member.ifaceId)),
            cells: { list: nameOf(config.ifaceLists, member.listId), iface: ifaceName(config, member.ifaceId) },
          })),
        buttons: [{ id: 'lists', label: 'Lists', run: { window: 'iface-lists' }, hint: 'Сами списки: здесь их создают, а на этой вкладке записывают в них интерфейсы.' }],
        empty: 'Пока пусто. Список — это ярлык на группу интерфейсов: «свои» или «провайдер». На заводской настройке их два, LAN и WAN, и правила Firewall смотрят на них. На сброшенном роутере ярлыков нет, их создают кнопкой Lists.',
      },
    },
    { id: 'ethernet', label: 'Ethernet', stub: 'Тот же список, но только гнёзда ether. Удобно, когда интерфейсов набралось много.' },
    { id: 'eoip', label: 'EoIP Tunnel', stub: EOIP },
    { id: 'ip-tunnel', label: 'IP Tunnel', stub: IPIP },
    { id: 'gre', label: 'GRE Tunnel', stub: GRE },
    {
      id: 'vlan',
      label: 'VLAN',
      list: {
        collection: 'ifaces',
        columns: [...IFACE_COLUMNS, { id: 'vlanId', label: 'VLAN ID', width: 60, align: 'right' }, { id: 'parent', label: 'Interface', width: 100 }],
        rows: (ctx) => ifaceRows(ctx, (iface) => iface.kind === 'vlan'),
        open: openIface,
        add: { dialog: 'vlan' },
        empty: 'Пока пусто. VLAN — это отдельная сеть на том же проводе; здесь у роутера появляется в ней свой «вход».',
      },
    },
    { id: 'vxlan', label: 'VXLAN', versions: ['v7'], stub: 'Растягивает одну локальную сеть поверх другой. Нужен в дата-центрах, дома не встречается.', diff: 'В v6 такой вкладки не было.' },
    { id: 'vrrp', label: 'VRRP', stub: VRRP },
    { id: 'bonding', label: 'Bonding', stub: BONDING },
    { id: 'lte', label: 'LTE', stub: 'Модемы для мобильного интернета. Вкладка оживает, если модем встроен в роутер или воткнут в USB.' },
    { id: 'vrf', label: 'VRF', versions: ['v7'], stub: 'Несколько независимых таблиц маршрутов в одном роутере. Дома не нужно.', diff: 'В v6 это была вкладка VRF в окне IP > Routes.' },
  ],
}
