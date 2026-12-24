import { addItem, ifaceById, updateItem } from '@/core/router/edit'
import { BRIDGE_MAC } from '@/core/router/initial'
import type { BridgeIface } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { plain } from '../options'
import { freeName, ifaceNameError, ifaceStatus, ifaceTitle, ifaceWhat, newId, vlanNumberError } from '../records'
import { IFACE_KIND } from '../windows/interfaces'
import { arpFields, frameFields, TORCH, TRAFFIC_TAB } from './ether'

export const FRAME_TYPES = plain('admit all', 'admit only VLAN tagged', 'admit only untagged and priority tagged')

/** Галочки, которые в WinBox есть, а в модели роутера нет: показываем серыми в их обычном положении. */
const GREY = { igmpSnooping: false, dhcpSnooping: false, fastForward: true }

type BridgeDraft = Pick<BridgeIface, 'name' | 'protocolMode' | 'vlanFiltering' | 'frameTypes' | 'ingressFiltering' | 'disabled'> & { pvid: string } & typeof GREY

export const bridgeDialog = defineDialog<BridgeDraft>({
  id: 'bridge',
  title: (_draft, ctx, itemId) => ifaceTitle(ctx, itemId),
  collection: 'ifaces',
  about: 'Сам мост: имя, защита от петель и главный выключатель VLAN. Какие порты в него входят, решают не здесь, а на вкладке Ports окна Bridge.',
  winbox4: 'Те же поля, но General, STP и VLAN идут одной прокручиваемой страницей.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя моста. LAN — внутренняя сеть, поэтому bridge-lan сразу говорит, что за ним дом, а не интернет.' },
        { kind: 'info', key: 'type', label: 'Type', value: () => IFACE_KIND.bridge.type, hint: 'Вид интерфейса: виртуальный, объединяет несколько портов.' },
        { kind: 'closed', key: 'mtu', label: 'MTU', hint: 'Пусто — мост сам подберёт размер пакета по своим портам. Так и оставляют.' },
        ...frameFields(IFACE_KIND.bridge.l2mtu),
        {
          kind: 'info',
          key: 'mac',
          label: 'MAC Address',
          value: (_draft, ctx, itemId) => {
            const port = ctx.runtime.bridgePorts.find((item) => item.bridgeId === itemId)
            return ifaceById(ctx.config, port?.ifaceId ?? '')?.mac ?? '00:00:00:00:00:00'
          },
          hint: 'Мост берёт его у одного из своих портов. Пока портов нет, здесь нули.',
        },
        ...arpFields,
        { kind: 'closed', key: 'adminMac', label: 'Admin. MAC Address', hint: 'Свой постоянный MAC, чтобы он не менялся вслед за портами. На заводской конфигурации заполнен.' },
        { kind: 'info', key: 'ageingTime', label: 'Ageing Time', value: () => '00:05:00', hint: 'Через сколько мост забудет устройство, которое замолчало.' },
        { kind: 'check', key: 'igmpSnooping', label: 'IGMP Snooping', readOnly: true, hint: 'Разбирать, кому нужны групповые рассылки вроде IPTV, и не слать их всем подряд.' },
        { kind: 'check', key: 'dhcpSnooping', label: 'DHCP Snooping', readOnly: true, hint: 'Не пускать в сеть чужие DHCP-серверы: их ответы пройдут только с портов, где стоит Trusted.' },
        { kind: 'check', key: 'fastForward', label: 'Fast Forward', readOnly: true, hint: 'Ускоренная пересылка, когда в мосту ровно два порта. По умолчанию включена.' },
      ],
    },
    {
      id: 'stp',
      label: 'STP',
      fields: [
        {
          kind: 'select',
          key: 'protocolMode',
          label: 'Protocol Mode',
          options: () => plain('none', 'STP', 'RSTP', 'MSTP'),
          hint: 'Защита от петли: если два порта случайно соединить кабелем, мост сам отключит лишний путь. RSTP стоит по умолчанию, его и оставляют.',
        },
        { kind: 'info', key: 'priority', label: 'Priority', value: () => '8000 hex', hint: 'Кто главный, когда свитчей несколько: у кого число меньше, тот и главный.' },
        { kind: 'info', key: 'maxMessageAge', label: 'Max Message Age', value: () => '00:00:20', hint: 'Сколько ждать вестей от главного свитча, прежде чем искать нового.' },
        { kind: 'info', key: 'forwardDelay', label: 'Forward Delay', value: () => '00:00:15', hint: 'Пауза перед тем, как новый порт начнёт пересылать кадры.' },
        { kind: 'info', key: 'transmitHoldCount', label: 'Transmit Hold Count', value: () => '6', hint: 'Сколько служебных сообщений порт может отправить подряд.' },
      ],
    },
    {
      id: 'vlan',
      label: 'VLAN',
      fields: [
        {
          kind: 'check',
          key: 'vlanFiltering',
          label: 'VLAN Filtering',
          hint: 'Главный выключатель VLAN. Без этой галочки мост не смотрит на метки, а PVID портов ни на что не влияет. Включают последним шагом: если вкладка VLANs ещё не готова, можно отрезать от роутера самого себя.',
        },
        { kind: 'info', key: 'etherType', label: 'EtherType', value: () => '0x8100', hint: 'Вид метки. 0x8100 — обычный VLAN, менять не нужно.' },
        { kind: 'text', key: 'pvid', label: 'PVID', hint: 'В каком VLAN находится сам роутер, когда кадры идут без метки. Обычно 1, так и оставляют.' },
        { kind: 'select', key: 'frameTypes', label: 'Frame Types', options: () => FRAME_TYPES, hint: 'Какие кадры пускать к самому роутеру: любые (admit all), только с меткой или только без метки.' },
        {
          kind: 'check',
          key: 'ingressFiltering',
          label: 'Ingress Filtering',
          hint: 'Не принимать кадр, если его VLAN не записан за этим входом.',
          diff: 'У нового моста в v6 галочка снята, в v7 стоит.',
        },
      ],
    },
    { id: 'status', label: 'Status', stub: 'Кто сейчас главный в сети по протоколу STP и сколько портов в мосту работает.' },
    TRAFFIC_TAB,
  ],
  create: (ctx) => ({ ...GREY, name: freeName(ctx.config.ifaces, 'bridge'), protocolMode: 'RSTP', vlanFiltering: false, pvid: '1', frameTypes: 'admit all', ingressFiltering: ctx.version === 'v7', disabled: false }),
  load: (itemId, ctx) => {
    const iface = ifaceById(ctx.config, itemId)
    if (iface?.kind !== 'bridge') return null
    const { name, protocolMode, vlanFiltering, pvid, frameTypes, ingressFiltering, disabled } = iface
    return { ...GREY, name, protocolMode, vlanFiltering, pvid: String(pvid), frameTypes, ingressFiltering, disabled }
  },
  validate: (draft, ctx, itemId) => ifaceNameError(ctx, itemId, draft.name) ?? vlanNumberError('PVID', draft.pvid, ifaceWhat(ctx, itemId)),
  save: (draft, ctx, itemId) => {
    const { protocolMode, vlanFiltering, frameTypes, ingressFiltering } = draft
    const fields = { name: draft.name.trim(), protocolMode, vlanFiltering, pvid: Number(draft.pvid), frameTypes, ingressFiltering }
    if (itemId !== null) return { config: updateItem(ctx.config, 'ifaces', itemId, fields), itemId }
    const iface: BridgeIface = { ...fields, id: newId(ctx.config, 'bridge'), kind: 'bridge', mac: BRIDGE_MAC, disabled: draft.disabled, comment: '' }
    return { config: addItem(ctx.config, 'ifaces', iface), itemId: iface.id }
  },
  buttons: [TORCH],
  status: ifaceStatus,
})
