import { ifaceById, updateItem } from '@/core/router/edit'
import { defineDialog } from '../../engine/define'
import type { ClosedField, InfoField } from '../../engine/types'
import { ifaceNameError, ifaceStatus, ifaceTitle } from '../records'
import { IFACE_KIND } from '../windows/interfaces'

// ---------- общее для порта, моста и VLAN ----------

type GreyField = InfoField<object> | ClosedField

const grey = (key: string, label: string, value: string, hint: string): InfoField<object> => ({ kind: 'info', key, label, value: () => value, hint })

export const mtuField = grey('mtu', 'MTU', '1500', 'Самый большой пакет, который пройдёт целиком. Для обычной сети это 1500.')
export const frameFields = (l2mtu: string): GreyField[] => [
  grey('actualMtu', 'Actual MTU', '1500', 'Какой размер пакета работает на самом деле.'),
  grey('l2Mtu', 'L2 MTU', l2mtu, 'Размер кадра вместе со служебными наклейками. Запас нужен, чтобы поместилась метка VLAN.'),
]
export const arpFields: GreyField[] = [
  grey('arp', 'ARP', 'enabled', 'Отвечать ли на вопрос «у кого этот IP?». enabled — обычный режим.'),
  { kind: 'closed', key: 'arpTimeout', label: 'ARP Timeout', hint: 'Сколько помнить, какой MAC у какого IP. Пусто — как в общих настройках.' },
]

export const TORCH = { id: 'torch', label: 'Torch', run: { stub: 'Живой трафик на этом интерфейсе: кто, куда и с какой скоростью. Помогает понять, кто занял весь интернет.' } }
export const TRAFFIC_TAB = { id: 'traffic', label: 'Traffic', stub: 'График загрузки интерфейса прямо сейчас: сколько принято и сколько отправлено.' }

// ---------- сам порт ----------

interface EtherDraft {
  name: string
  disabled: boolean
}

export const etherDialog = defineDialog<EtherDraft>({
  id: 'ether',
  title: (_draft, ctx, itemId) => ifaceTitle(ctx, itemId),
  collection: 'ifaces',
  // Гнездо впаяно в роутер: ни копии, ни удаления.
  without: () => ['copy', 'remove'],
  about: 'Одно гнездо роутера. Чаще всего сюда заходят, чтобы дать порту понятное имя, проверить кабель или выключить порт.',
  winbox4: 'Те же поля, но вкладки идут одной прокручиваемой страницей. Torch и Cable Test — в полосе справа.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя порта. На работу не влияет, но потом его видно в каждом правиле, поэтому удобно подписать, что сюда воткнуто.' },
        grey('type', 'Type', IFACE_KIND.ether.type, 'Вид интерфейса: обычное гнездо под сетевой кабель.'),
        mtuField,
        ...frameFields(IFACE_KIND.ether.l2mtu),
        grey('maxL2Mtu', 'Max L2 MTU', '9214', 'Предел железа. У каждой модели свой.'),
        {
          kind: 'info',
          key: 'mac',
          label: 'MAC Address',
          value: (_draft, ctx, itemId) => ifaceById(ctx.config, itemId ?? '')?.mac ?? '',
          hint: 'Заводской номер порта. Меняют редко: например, если провайдер привязал интернет к номеру старого роутера.',
        },
        ...arpFields,
      ],
    },
    { id: 'ethernet', label: 'Ethernet', stub: 'Скорость порта. Auto Negotiation — порт сам договаривается с соседом, поэтому обычно здесь ничего не трогают.' },
    { id: 'loop-protect', label: 'Loop Protect', stub: 'Защита от петли: если один кабель случайно воткнули в две розетки сети, роутер заметит это и на время выключит порт.' },
    { id: 'overall-stats', label: 'Overall Stats', stub: 'Сколько всего прошло через порт.' },
    { id: 'rx-stats', label: 'Rx Stats', stub: 'Подробно о принятом. Если растёт счётчик FCS Error, первым делом меняют кабель.' },
    { id: 'tx-stats', label: 'Tx Stats', stub: 'Подробно об отправленном.' },
    { id: 'status', label: 'Status', stub: 'На какой скорости договорились порт и сосед. Если вместо гигабита видно 100Mbps, часто виноват кабель.' },
    TRAFFIC_TAB,
  ],
  load: (itemId, ctx) => {
    const iface = ifaceById(ctx.config, itemId)
    return iface?.kind === 'ether' ? { name: iface.name, disabled: iface.disabled } : null
  },
  validate: (draft, ctx, itemId) => ifaceNameError(ctx, itemId, draft.name),
  save: (draft, ctx, itemId) => ({ config: updateItem(ctx.config, 'ifaces', itemId ?? '', { name: draft.name.trim() }), itemId: itemId ?? '' }),
  buttons: [
    TORCH,
    { id: 'cable-test', label: 'Cable Test', run: { stub: 'Проверяет кабель: цел ли он и, если оборван, на каком примерно метре.' } },
    { id: 'blink', label: 'Blink', run: { stub: 'Мигает лампочкой порта. Так ищут нужное гнездо в шкафу с десятком роутеров.' } },
    { id: 'reset-mac', label: 'Reset MAC Address', run: { stub: 'Возвращает порту заводской MAC-адрес, если его меняли.' } },
    { id: 'reset-counters', label: 'Reset Counters', run: { stub: 'Обнуляет счётчики порта. Удобно, чтобы увидеть, растут ли ошибки прямо сейчас.' } },
  ],
  status: (draft, ctx, itemId) => {
    const iface = ifaceById(ctx.config, itemId ?? '')
    return [...ifaceStatus(draft, ctx, itemId), iface?.kind === 'ether' && iface.linkUp ? 'link ok' : 'no link']
  },
})
