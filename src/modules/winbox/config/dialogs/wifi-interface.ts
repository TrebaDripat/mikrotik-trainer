import { ifaceById } from '@/core/router/edit'
import type { WifiIface } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { ifaceOptions } from '../options'
import { byName, freeName, ifaceNameError, ifaceStatus, ifaceTitle } from '../records'
import { noCopyOfRadio, orNull, saveItem, virtualMac, WINBOX4_DIALOG } from '../wifi-common'
import { COUNTRIES, NO_SETTINGS, profileTabs, RADIO_FIELDS, settingsToSave, WIFI_MODES } from './wifi-configuration'

/** masterId: null - само радио, пустая строка - виртуальная точка, для которой радио ещё не выбрали. */
type WifiDraft = Omit<WifiIface, 'id' | 'kind'>

const isRadio = (draft: WifiDraft) => draft.masterId === null
const FROM_PROFILE = 'Пусто — как в профиле Configuration.'

export const wifiInterfaceDialog = defineDialog<WifiDraft>({
  id: 'wifi-interface',
  title: (_draft, ctx, itemId) => ifaceTitle(ctx, itemId),
  collection: 'ifaces',
  without: noCopyOfRadio,
  about: 'Само радио или виртуальная точка на нём. Почти всё приходит из профиля Configuration, а вписанное здесь важнее профиля.',
  winbox4: WINBOX4_DIALOG,
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя интерфейса внутри роутера. Телефоны видят не его, а SSID.' },
        { kind: 'info', key: 'defaultName', label: 'Default Name', value: (d, _ctx, itemId) => (isRadio(d) ? (itemId ?? '') : ''), hint: 'Заводское имя радио. Выручает, если интерфейс переименовали. У виртуальной точки его нет.' },
        { kind: 'info', key: 'type', label: 'Type', value: () => 'WiFi', hint: 'Вид интерфейса. В v7 с новым драйвером это WiFi и у радио, и у виртуальной точки.' },
        { kind: 'info', key: 'mtu', label: 'MTU', value: () => '1500', hint: 'Самый большой пакет, который пройдёт целиком. Для обычной сети это 1500.' },
        { kind: 'info', key: 'macAddress', label: 'MAC Address', value: (d) => d.mac, hint: 'Адрес точки в эфире. У радио он заводской, виртуальной точке роутер придумывает его сам.' },
        {
          kind: 'select',
          key: 'masterId',
          label: 'Master Interface',
          optional: true,
          readOnly: isRadio,
          options: (ctx) => ifaceOptions(ctx, (iface) => iface.kind === 'wifi' && iface.masterId === null),
          hint: 'На каком радио живёт виртуальная точка: канал она берёт у него. У самого радио поле пустое.',
          diff: 'В v6 виртуальную точку создавали пунктом Virtual у кнопки «+».',
        },
        { kind: 'select', key: 'mode', label: 'Mode', optional: true, options: () => WIFI_MODES, hint: `Точка доступа (ap) или клиент чужой сети (station). ${FROM_PROFILE}`, diff: 'В v6 режим точки назывался ap bridge.' },
      ],
    },
    {
      id: 'configuration',
      label: 'Configuration',
      fields: [
        {
          kind: 'select',
          key: 'configurationId',
          label: 'Configuration',
          optional: true,
          options: ({ config }) => byName(config.wifiConfigurations),
          hint: 'Готовый профиль с вкладки Configuration. Из него придут SSID, канал, пароль и мост.',
          diff: 'В v6 такого поля нет: всё вписывали прямо в wlan1.',
        },
        { kind: 'text', key: 'ssid', label: 'SSID', optional: true, hint: `Имя сети, которое увидят телефоны. ${FROM_PROFILE}` },
        { kind: 'select', key: 'country', label: 'Country', optional: true, options: () => COUNTRIES, hint: `Страна, где стоит роутер: от неё зависят каналы и мощность. ${FROM_PROFILE}` },
        { kind: 'check', key: 'hideSsid', label: 'Hide SSID', hint: 'Не показывать имя в списке сетей. Защиты это не добавляет: имя всё равно можно подслушать в эфире.' },
        ...RADIO_FIELDS,
      ],
    },
    ...profileTabs<WifiDraft>({ channel: FROM_PROFILE, security: FROM_PROFILE, datapath: FROM_PROFILE }),
    { id: 'status', label: 'Status', stub: 'Что происходит сейчас: канал, мощность и сколько клиентов подключено.' },
    { id: 'traffic', label: 'Traffic', stub: 'График скорости через этот интерфейс прямо сейчас.' },
  ],
  /** Радио в роутер не добавить, поэтому новая запись - всегда виртуальная точка. */
  create: ({ config }) => ({
    name: freeName(config.ifaces, 'wifi'),
    mac: virtualMac(config),
    masterId: '',
    radio: '5ghz',
    configurationId: null,
    ...NO_SETTINGS,
    disabled: false,
    comment: '',
  }),
  load: (itemId, { config }) => {
    const iface = ifaceById(config, itemId)
    if (iface?.kind !== 'wifi') return null
    const { id: _id, kind: _kind, ...draft } = iface
    return draft
  },
  validate: (draft, ctx, itemId) => ifaceNameError(ctx, itemId, draft.name),
  save: (draft, { config }, itemId) => {
    const master = ifaceById(config, draft.masterId ?? '')
    return saveItem(config, 'ifaces', 'vap', itemId, {
      ...draft,
      ...settingsToSave(draft),
      kind: 'wifi',
      configurationId: orNull(draft.configurationId),
      radio: master?.kind === 'wifi' ? master.radio : draft.radio,
      mac: itemId === null ? virtualMac(config) : draft.mac,
    })
  },
  buttons: [
    { id: 'torch', label: 'Torch', run: { stub: 'Живой трафик на этом интерфейсе: кто, куда и с какой скоростью.' } },
    { id: 'scan', label: 'Scan', run: { stub: 'Показывает чужие сети вокруг. Пока идёт поиск, подключённые телефоны могут отвалиться.' } },
    { id: 'freq-usage', label: 'Freq. Usage', run: { stub: 'Насколько занят каждый канал. Так выбирают, где соседей меньше.' } },
  ],
  status: ifaceStatus,
})
