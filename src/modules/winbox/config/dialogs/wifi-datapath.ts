import type { WifiDatapath } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { ifaceOptions } from '../options'
import { freeName, itemTitle, itemWhat, nameError, vlanNumberError } from '../records'
import { loadItem, orNull, saveItem, WINBOX4_DIALOG } from '../wifi-common'

/** В поле VLAN ID строка, в настройках роутера число; пустая строка - null, метку не клеить. */
type DatapathDraft = Omit<WifiDatapath, 'id' | 'vlanId'> & { vlanId: string }

const KIND = 'WiFi Datapath'

export const wifiDatapathDialog = defineDialog<DatapathDraft>({
  id: 'wifi-datapath',
  title: (_draft, { config }, itemId) => itemTitle(KIND, config.wifiDatapaths, itemId),
  collection: 'wifiDatapaths',
  about: 'Куда попадёт тот, кто подключился по Wi-Fi: в какой мост и в какой VLAN.',
  winbox4: WINBOX4_DIALOG,
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Название профиля, только для тебя.' },
        {
          kind: 'select',
          key: 'bridgeId',
          label: 'Bridge',
          optional: true,
          options: (ctx) => ifaceOptions(ctx, (iface) => iface.kind === 'bridge'),
          hint: 'В какой мост добавить Wi-Fi. Роутер сделает это сам, и в Bridge > Ports появится строка с флагом D.',
          diff: 'В v6 такого поля нет: Wi-Fi добавляют в мост руками в Bridge > Ports.',
        },
        {
          kind: 'text',
          key: 'vlanId',
          label: 'VLAN ID',
          optional: true,
          hint: 'Какую метку VLAN клеить всем, кто подключился. Работает с пакетом wifi-qcom, это модели с Wi-Fi 6. С пакетом wifi-qcom-ac — нет: там номер ставят в PVID порта в Bridge > Ports.',
          diff: 'В v6 это VLAN Mode и VLAN ID в настройках точки доступа.',
        },
        {
          kind: 'check',
          key: 'clientIsolation',
          label: 'Client Isolation',
          hint: 'Подключённые устройства не видят друг друга. Гостям в самый раз, а дома помешает: телефон не найдёт телевизор.',
          diff: 'В v6 то же самое делала снятая галочка Default Forward.',
        },
        { kind: 'closed', key: 'interfaceList', label: 'Interface List', hint: 'В какую группу интерфейсов добавить Wi-Fi. На группы ссылаются правила в IP > Firewall.' },
      ],
    },
  ],
  create: ({ config }) => ({ name: freeName(config.wifiDatapaths, 'datapath'), bridgeId: null, vlanId: '', clientIsolation: false, disabled: false, comment: '' }),
  load: (itemId, { config }) => {
    const item = loadItem(config, 'wifiDatapaths', itemId)
    return item && { ...item, vlanId: item.vlanId === null ? '' : String(item.vlanId) }
  },
  validate: ({ name, vlanId }, { config }, itemId) =>
    nameError(KIND, config.wifiDatapaths, itemId, name) ?? (vlanId === '' ? null : vlanNumberError('VLAN ID', vlanId, itemWhat(KIND, config.wifiDatapaths, itemId))),
  save: (draft, { config }, itemId) =>
    saveItem(config, 'wifiDatapaths', 'wifi-dp', itemId, { ...draft, bridgeId: orNull(draft.bridgeId), vlanId: draft.vlanId === '' ? null : Number(draft.vlanId) }),
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
