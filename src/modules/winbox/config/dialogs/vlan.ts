import { addItem, ifaceById, updateItem } from '@/core/router/edit'
import type { VlanIface } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { ifaceOptions } from '../options'
import { freeName, ifaceNameError, ifaceStatus, ifaceTitle, ifaceWhat, newId, vlanNumberError } from '../records'
import { IFACE_KIND } from '../windows/interfaces'
import { arpFields, frameFields, mtuField, TORCH, TRAFFIC_TAB } from './ether'

interface VlanDraft {
  name: string
  vlanId: string
  parentId: string
  useServiceTag: boolean
  disabled: boolean
}

export const vlanDialog = defineDialog<VlanDraft>({
  id: 'vlan',
  title: (_draft, ctx, itemId) => ifaceTitle(ctx, itemId),
  collection: 'ifaces',
  about: 'Вход роутера в отдельную сеть на том же проводе. Кадры с нужной меткой попадают сюда, и дальше этот интерфейс живёт как обычный порт: у него свой адрес и свой DHCP-сервер.',
  winbox4: 'Те же поля, вкладки идут одной прокручиваемой страницей.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя для себя. Удобно, когда в нём видно и номер, и смысл: vlan20-guest.' },
        { kind: 'info', key: 'type', label: 'Type', value: () => IFACE_KIND.vlan.type, hint: 'Вид интерфейса: виртуальный, живёт поверх другого.' },
        mtuField,
        ...frameFields(IFACE_KIND.vlan.l2mtu),
        {
          kind: 'info',
          key: 'mac',
          label: 'MAC Address',
          value: (draft, ctx) => ifaceById(ctx.config, draft.parentId)?.mac ?? '',
          hint: 'Достаётся от интерфейса, на котором висит этот VLAN.',
        },
        ...arpFields,
        { kind: 'text', key: 'vlanId', label: 'VLAN ID', hint: 'Номер метки на кадрах, от 1 до 4094. На всех свитчах по пути этот номер должен быть одинаковым.' },
        {
          kind: 'select',
          key: 'parentId',
          label: 'Interface',
          options: (ctx) => ifaceOptions(ctx),
          hint: 'На чём висит VLAN. Если порты собраны в мост, выбирают сам мост, а не отдельный порт в нём.',
        },
        { kind: 'check', key: 'useServiceTag', label: 'Use Service Tag', readOnly: true, hint: 'Другой вид метки, для сетей провайдеров (QinQ). Дома и в офисе галочка не нужна.' },
      ],
    },
    { id: 'loop-protect', label: 'Loop Protect', stub: 'Защита от петли, такая же, как у обычного порта.' },
    { id: 'status', label: 'Status', stub: 'Когда интерфейс в последний раз включался и выключался.' },
    TRAFFIC_TAB,
  ],
  create: (ctx) => ({ name: freeName(ctx.config.ifaces, 'vlan'), vlanId: '1', parentId: ifaceOptions(ctx)[0]?.value ?? '', useServiceTag: false, disabled: false }),
  load: (itemId, ctx) => {
    const iface = ifaceById(ctx.config, itemId)
    return iface?.kind === 'vlan' ? { name: iface.name, vlanId: String(iface.vlanId), parentId: iface.parentId, useServiceTag: false, disabled: iface.disabled } : null
  },
  validate: (draft, ctx, itemId) => ifaceNameError(ctx, itemId, draft.name) ?? vlanNumberError('VLAN ID', draft.vlanId, ifaceWhat(ctx, itemId)),
  save: (draft, ctx, itemId) => {
    const fields = { name: draft.name.trim(), vlanId: Number(draft.vlanId), parentId: draft.parentId, mac: ifaceById(ctx.config, draft.parentId)?.mac ?? '' }
    if (itemId !== null) return { config: updateItem(ctx.config, 'ifaces', itemId, fields), itemId }
    const iface: VlanIface = { ...fields, id: newId(ctx.config, 'vlan'), kind: 'vlan', disabled: draft.disabled, comment: '' }
    return { config: addItem(ctx.config, 'ifaces', iface), itemId: iface.id }
  },
  buttons: [TORCH],
  status: ifaceStatus,
})
