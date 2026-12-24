import { visibleIfaces } from '@/core/router/edit'
import { ifaceFlags } from '@/core/router/runtime'
import type { Ctx, Row, WindowDef } from '../../engine/types'
import { wlanType } from '../dialogs/wlan'
import { hidden, profileRow, registrationRows } from '../wifi-common'
import { refuseIface } from './interfaces'

const wlanRows = (ctx: Ctx): Row[] =>
  visibleIfaces(ctx.config, ctx.version).flatMap((iface): Row[] => {
    if (iface.kind !== 'wlan') return []
    const { id, name, mac, mode, band, channelWidth, frequency, ssid, comment, disabled } = iface
    return [
      {
        id,
        flags: ifaceFlags(ctx.config, ctx.runtime, iface),
        comment,
        disabled,
        icon: 'row-wifi',
        cells: { name, type: wlanType(iface), mtu: '1500', tx: '0 bps', rx: '0 bps', mac, mode, band, channelWidth, frequency, ssid },
      },
    ]
  })

function refuseProfile(rowId: string, _operation: string, { config }: Ctx): string | null {
  const profile = config.securityProfiles.find((item) => item.id === rowId)
  if (!profile) return null
  const what = `Couldn't remove Security Profile <${profile.name}>`
  if (rowId === 'sec-profile:default') return `${what} - can not remove default profile (6)`
  const used = config.ifaces.some((iface) => iface.kind === 'wlan' && iface.securityProfileId === rowId)
  return used ? `${what} - security profile is in use (6)` : null
}

export const wirelessWindow: WindowDef = {
  id: 'wireless',
  title: 'Wireless Tables',
  size: { w: 900, h: 330 },
  versions: ['v6'],
  counterpart: 'wifi',
  counterpartTabs: { 'wifi-interfaces': 'wifi', 'security-profiles': 'security', channels: 'channel', registration: 'registration', 'access-list': 'access-list', interworking: 'interworking' },
  about: 'Весь Wi-Fi в v6: сами точки доступа (WiFi Interfaces), пароли (Security Profiles) и кто сейчас подключён (Registration).',
  diff: 'В v7 с новым драйвером вместо Wireless — меню WiFi. Пароль, канал и мост там лежат отдельными профилями, а собирает их Configuration.',
  winbox4: 'Меню и вкладки те же. Новую запись создаёт кнопка New, а радио включает кнопка Enable.',
  tabs: [
    {
      id: 'wifi-interfaces',
      label: 'WiFi Interfaces',
      diff: 'В v7 вкладка называется просто WiFi.',
      list: {
        collection: 'ifaces',
        refuse: refuseIface,
        add: {
          menu: [
            { id: 'virtual', label: 'Virtual', run: { dialog: 'wlan', arg: 'virtual' } },
            { id: 'wds', label: 'WDS', run: { stub: 'Связь двух точек доступа между собой по радио. Для телефонов и ноутбуков не нужна.' } },
            { id: 'nstreme-dual', label: 'Nstreme Dual', run: { stub: 'Две радиокарты как одна: первая только передаёт, вторая только принимает. Старая технология для радиомостов.' } },
          ],
        },
        open: (rowId) => ({ dialog: 'wlan', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 78 },
          { id: 'type', label: 'Type', width: 70 },
          { id: 'mtu', label: 'Actual MTU', width: 64, align: 'right' },
          { id: 'tx', label: 'Tx', width: 48, align: 'right' },
          { id: 'rx', label: 'Rx', width: 48, align: 'right' },
          { id: 'mac', label: 'MAC Address', width: 112 },
          { id: 'mode', label: 'Mode', width: 64 },
          { id: 'band', label: 'Band', width: 82 },
          { id: 'channelWidth', label: 'Channel Width', width: 82 },
          { id: 'frequency', label: 'Frequency', width: 60, align: 'right' },
          { id: 'ssid', label: 'SSID', width: 86 },
        ],
        rows: wlanRows,
        buttons: [
          { id: 'cap', label: 'CAP', run: { stub: 'Отдаёт радио под управление другого роутера с CAPsMAN. Так настраивают сразу много точек доступа.' } },
          { id: 'wps-client', label: 'WPS Client', run: { stub: 'Подключает сам роутер к чужой точке по кнопке WPS, без ввода пароля.' } },
          { id: 'setup-repeater', label: 'Setup Repeater', run: { stub: 'Делает из роутера повторитель: он ловит чужой Wi-Fi и раздаёт его дальше.' } },
          { id: 'scanner', label: 'Scanner', run: { stub: 'Показывает чужие сети вокруг. Пока идёт поиск, подключённые телефоны могут отвалиться.' } },
          { id: 'freq-usage', label: 'Freq. Usage', run: { stub: 'Насколько занят каждый канал. Так выбирают, где соседей меньше.' } },
          { id: 'alignment', label: 'Alignment', run: { stub: 'Помогает навести антенны радиомоста друг на друга по силе сигнала.' } },
          { id: 'sniffer', label: 'Wireless Sniffer', run: { stub: 'Записывает всё, что летит по радио на выбранном канале. Инструмент для сложных случаев.' } },
          { id: 'snooper', label: 'Wireless Snooper', run: { stub: 'Показывает, какие сети и клиенты занимают эфир.' } },
        ],
      },
    },
    { id: 'w60g', label: 'W60G Station', stub: 'Клиенты радиомостов на 60 ГГц. На домашнем роутере здесь пусто.' },
    { id: 'nstreme-dual', label: 'Nstreme Dual', stub: 'Пары радиокарт, которые работают как одна. Старая технология для радиомостов.' },
    { id: 'access-list', label: 'Access List', stub: 'Кого пускать к точке: по MAC, по силе сигнала, по времени. Пусто — пускаем всех, кто знает пароль.' },
    {
      id: 'registration',
      label: 'Registration',
      list: {
        columns: [
          { id: 'mac', label: 'MAC Address', width: 124 },
          { id: 'iface', label: 'Interface', width: 90 },
          { id: 'uptime', label: 'Uptime', width: 70 },
          { id: 'ap', label: 'AP', width: 40 },
          { id: 'activity', label: 'Last Activity (s)', width: 96, align: 'right' },
          { id: 'signals', label: 'Tx/Rx Signal Strength (dBm)', width: 170 },
        ],
        rows: registrationRows,
        empty: 'Никого: точка выключена или никто ещё не подключился.',
      },
    },
    { id: 'connect-list', label: 'Connect List', stub: 'Когда роутер сам работает клиентом: к каким точкам ему можно подключаться.' },
    {
      id: 'security-profiles',
      label: 'Security Profiles',
      diff: 'В v7 пароли переехали на вкладку Security.',
      list: {
        collection: 'securityProfiles',
        alwaysOn: true,
        refuse: refuseProfile,
        add: { dialog: 'security-profile' },
        open: (rowId) => ({ dialog: 'security-profile', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 110 },
          { id: 'mode', label: 'Mode', width: 120 },
          { id: 'authTypes', label: 'Authentication Types', width: 150 },
          { id: 'unicastCiphers', label: 'Unicast Ciphers', width: 100 },
          { id: 'groupCiphers', label: 'Group Ciphers', width: 100 },
          { id: 'wpaKey', label: 'WPA Pre-Shared Key', width: 124 },
          { id: 'wpa2Key', label: 'WPA2 Pre-Shared Key', width: 128 },
        ],
        rows: ({ config }) =>
          config.securityProfiles.map((item) => ({
            ...profileRow(item, {
              mode: item.mode,
              authTypes: item.authTypes.join(', '),
              unicastCiphers: item.unicastCiphers.join(', '),
              groupCiphers: item.groupCiphers.join(', '),
              wpaKey: hidden(item.wpaKey),
              wpa2Key: hidden(item.wpa2Key),
            }),
            flags: item.id === 'sec-profile:default' ? '*' : '',
          })),
      },
    },
    { id: 'channels', label: 'Channels', stub: 'Свой список частот для радиомостов с нестандартными каналами. Дома не нужен.', diff: 'В v7 вкладка Channel — обычное место для частоты и ширины канала.' },
    { id: 'interworking', label: 'Interworking Profiles', stub: 'Hotspot 2.0: телефон сам входит в сеть оператора или заведения. Дома не нужно.' },
  ],
}
