import type { WifiConfiguration, WifiSettings } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import type { ClosedField, DialogTab, FieldDef } from '../../engine/types'
import { plain } from '../options'
import { byName, freeName, itemTitle, nameError } from '../records'
import { loadItem, orNull, saveItem, WINBOX4_DIALOG } from '../wifi-common'

type ConfigurationDraft = Omit<WifiConfiguration, 'id'>

const KIND = 'WiFi Configuration'

export const WIFI_MODES = plain('ap', 'station', 'station bridge', 'station pseudobridge')
export const COUNTRIES = plain(
  'Austria', 'Bulgaria', 'Estonia', 'Finland', 'France', 'Georgia', 'Germany', 'Italy', 'Kazakhstan', 'Latvia',
  'Lithuania', 'Poland', 'Romania', 'Spain', 'Sweden', 'Ukraine', 'United Kingdom', 'United States',
)

/** Тонкая настройка радио: одинаковая в профиле и в самом интерфейсе. */
export const RADIO_FIELDS: ClosedField[] = [
  { kind: 'closed', key: 'antennaGain', label: 'Antenna Gain', hint: 'Усиление антенны. Роутер учитывает его, чтобы не превысить разрешённую мощность.' },
  { kind: 'closed', key: 'txPower', label: 'Tx Power', hint: 'Потолок мощности передатчика. Пусто — сколько позволяют страна и само радио.' },
  { kind: 'closed', key: 'chains', label: 'Chains', hint: 'Какие антенны использовать. Пусто — все.' },
]

const OWN_VALUE = 'Можно заполнить прямо здесь, без профиля. С профилем удобнее: поправил в одном месте — изменилось на всех радио.'
const own = (key: string, label: string): ClosedField => ({ kind: 'closed', key, label, hint: OWN_VALUE })

/** Вкладки, где выбирают готовые профили. unset - что будет, если профиль не выбрать. */
export function profileTabs<D extends WifiSettings>(unset: { channel: string; security: string; datapath: string }): DialogTab<D>[] {
  const channel: FieldDef<WifiSettings> = {
    kind: 'select',
    key: 'channelId',
    label: 'Channel',
    optional: true,
    options: ({ config }) => byName(config.wifiChannels),
    hint: `Профиль с вкладки Channel: частота, диапазон и ширина. ${unset.channel}`,
    diff: 'В v6 канал вписывали прямо в wlan1.',
  }
  const security: FieldDef<WifiSettings> = {
    kind: 'select',
    key: 'securityId',
    label: 'Security',
    optional: true,
    options: ({ config }) => byName(config.wifiSecurities),
    hint: `Профиль с вкладки Security: пароль и способ защиты. ${unset.security}`,
    diff: 'В v6 это поле Security Profile в wlan1.',
  }
  const datapath: FieldDef<WifiSettings> = {
    kind: 'select',
    key: 'datapathId',
    label: 'Datapath',
    optional: true,
    options: ({ config }) => byName(config.wifiDatapaths),
    hint: `Профиль с вкладки Datapath: в какой мост и в какой VLAN попадут клиенты. ${unset.datapath}`,
    diff: 'В v6 такого поля нет: Wi-Fi добавляют в мост руками в Bridge > Ports.',
  }
  const tabs: DialogTab<WifiSettings>[] = [
    { id: 'channel', label: 'Channel', fields: [channel, own('frequency', 'Frequency'), own('band', 'Band'), own('width', 'Width'), own('skipDfs', 'Skip DFS Channels'), own('reselectInterval', 'Reselect Interval')] },
    { id: 'security', label: 'Security', fields: [security, own('authTypes', 'Authentication Types'), own('passphrase', 'Passphrase'), own('encryption', 'Encryption'), own('wps', 'WPS'), own('managementProtection', 'Management Protection')] },
    { id: 'ft', label: 'FT', stub: 'Быстрый переход телефона между точками с одним именем сети. С одним роутером не нужен.' },
    { id: 'aaa', label: 'AAA', stub: 'Проверка логинов на сервере RADIUS: свой логин у каждого вместо общего пароля.' },
    { id: 'datapath', label: 'Datapath', fields: [datapath, own('bridge', 'Bridge'), own('vlanId', 'VLAN ID'), own('clientIsolation', 'Client Isolation'), own('interfaceList', 'Interface List')] },
    { id: 'interworking', label: 'Interworking', stub: 'Hotspot 2.0: телефон сам входит в сеть оператора или заведения. Дома не нужно.' },
    { id: 'steering', label: 'Steering', stub: 'Подсказывает телефону перейти на точку или диапазон получше. Полезно, когда точек несколько.' },
  ]
  return tabs as unknown as DialogTab<D>[]
}

/** Пустое поле в этих настройках - null: «возьми из профиля или сделай как обычно». */
export const settingsToSave = ({ mode, ssid, country, hideSsid, channelId, securityId, datapathId }: WifiSettings): WifiSettings => ({
  mode: orNull(mode),
  ssid: orNull(ssid),
  country: orNull(country),
  hideSsid,
  channelId: orNull(channelId),
  securityId: orNull(securityId),
  datapathId: orNull(datapathId),
})

export const NO_SETTINGS: WifiSettings = { mode: null, ssid: null, country: null, hideSsid: null, channelId: null, securityId: null, datapathId: null }

export const wifiConfigurationDialog = defineDialog<ConfigurationDraft>({
  id: 'wifi-configuration',
  title: (_draft, { config }, itemId) => itemTitle(KIND, config.wifiConfigurations, itemId),
  collection: 'wifiConfigurations',
  width: 510,
  about: 'Общая карточка Wi-Fi: имя сети вписывают здесь, а канал, пароль и мост берут из готовых профилей. Потом её выбирают в радио.',
  winbox4: WINBOX4_DIALOG,
  tabs: [
    {
      id: 'configuration',
      label: 'Configuration',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Название карточки, только для тебя. Не путай с SSID: телефоны видят его, а не это имя.' },
        {
          kind: 'select',
          key: 'mode',
          label: 'Mode',
          optional: true,
          options: () => WIFI_MODES,
          hint: 'ap — точка доступа, к ней подключаются телефоны. station — роутер сам подключается к чужой сети. Пусто — тоже ap.',
          diff: 'В v6 режим точки назывался ap bridge.',
        },
        { kind: 'text', key: 'ssid', label: 'SSID', optional: true, hint: 'Имя сети, которое увидят телефоны.', diff: 'В v6 SSID вписывали прямо в wlan1.' },
        { kind: 'select', key: 'country', label: 'Country', optional: true, options: () => COUNTRIES, hint: 'Страна, где стоит роутер. От неё зависит, какие каналы и какая мощность разрешены.' },
        { kind: 'check', key: 'hideSsid', label: 'Hide SSID', hint: 'Не показывать имя в списке сетей. Защиты это не добавляет: имя всё равно можно подслушать в эфире.' },
        ...RADIO_FIELDS,
      ],
    },
    ...profileTabs<ConfigurationDraft>({
      channel: 'Пусто — роутер выберет канал сам.',
      security: 'Пусто — сеть будет без пароля.',
      datapath: 'Пусто — в мост Wi-Fi сам не попадёт.',
    }),
  ],
  create: ({ config }) => ({ name: freeName(config.wifiConfigurations, 'cfg'), ...NO_SETTINGS, disabled: false, comment: '' }),
  load: (itemId, { config }) => loadItem(config, 'wifiConfigurations', itemId),
  validate: (draft, { config }, itemId) => nameError(KIND, config.wifiConfigurations, itemId, draft.name),
  save: ({ name, disabled, comment, ...settings }, { config }, itemId) => saveItem(config, 'wifiConfigurations', 'wifi-cfg', itemId, { name, ...settingsToSave(settings), disabled, comment }),
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
