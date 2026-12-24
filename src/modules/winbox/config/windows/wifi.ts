import { ifaceName, visibleIfaces } from '@/core/router/edit'
import { effectiveWifi, ifaceFlags } from '@/core/router/runtime'
import type { Ctx, Row, WindowDef } from '../../engine/types'
import { nameOf } from '../records'
import { hidden, profileRow, registrationRows } from '../wifi-common'
import { refuseIface } from './interfaces'

const wifiRows = (ctx: Ctx): Row[] =>
  visibleIfaces(ctx.config, ctx.version).flatMap((iface): Row[] => {
    if (iface.kind !== 'wifi') return []
    const { id, name, mac, comment, disabled } = iface
    return [
      {
        id,
        flags: ifaceFlags(ctx.config, ctx.runtime, iface),
        comment,
        disabled,
        icon: 'row-wifi',
        cells: {
          name,
          type: 'WiFi',
          mtu: '1500',
          tx: '0 bps',
          rx: '0 bps',
          mac,
          master: ifaceName(ctx.config, iface.masterId ?? ''),
          configuration: nameOf(ctx.config.wifiConfigurations, iface.configurationId),
          ssid: effectiveWifi(ctx.config, iface).ssid,
        },
      },
    ]
  })

export const wifiWindow: WindowDef = {
  id: 'wifi',
  title: 'WiFi',
  size: { w: 900, h: 330 },
  versions: ['v7'],
  counterpart: 'wireless',
  counterpartTabs: { wifi: 'wifi-interfaces', security: 'security-profiles', channel: 'channels', registration: 'registration', 'access-list': 'access-list', interworking: 'interworking' },
  about: 'Весь Wi-Fi в v7 с новым драйвером: пакет wifi-qcom или wifi-qcom-ac, раньше он назывался wifiwave2. На вкладке WiFi — сами радио, а пароль, канал и мост лежат отдельными профилями на соседних вкладках.',
  diff: 'В v6 это меню Wireless. Там канал и SSID вписывали прямо в wlan1, а пароль лежал в Security Profiles.',
  winbox4: 'Меню и вкладки те же. Новую запись создаёт кнопка New, а радио включает кнопка Enable.',
  tabs: [
    {
      id: 'wifi',
      label: 'WiFi',
      diff: 'В v6 вкладка называлась WiFi Interfaces.',
      list: {
        collection: 'ifaces',
        refuse: refuseIface,
        add: { dialog: 'wifi-interface', arg: 'virtual' },
        open: (rowId) => ({ dialog: 'wifi-interface', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 90 },
          { id: 'type', label: 'Type', width: 60 },
          { id: 'mtu', label: 'Actual MTU', width: 68, align: 'right' },
          { id: 'tx', label: 'Tx', width: 56, align: 'right' },
          { id: 'rx', label: 'Rx', width: 56, align: 'right' },
          { id: 'mac', label: 'MAC Address', width: 124 },
          { id: 'master', label: 'Master Interface', width: 100 },
          { id: 'configuration', label: 'Configuration', width: 110 },
          { id: 'ssid', label: 'SSID', width: 110 },
        ],
        rows: wifiRows,
        buttons: [
          { id: 'cap', label: 'CAP', run: { stub: 'Отдаёт радио под управление другого роутера с CAPsMAN. Так настраивают сразу много точек доступа.' } },
          { id: 'scan', label: 'Scan', run: { stub: 'Показывает чужие сети вокруг. Пока идёт поиск, подключённые телефоны могут отвалиться.' } },
          { id: 'freq-usage', label: 'Freq. Usage', run: { stub: 'Насколько занят каждый канал. Так выбирают, где соседей меньше.' } },
          { id: 'sniffer', label: 'Sniffer', run: { stub: 'Записывает всё, что летит по радио на выбранном канале. Инструмент для сложных случаев.' } },
        ],
      },
    },
    {
      id: 'configuration',
      label: 'Configuration',
      diff: 'В v6 такой вкладки нет: SSID и остальное вписывали прямо в wlan1.',
      list: {
        collection: 'wifiConfigurations',
        add: { dialog: 'wifi-configuration' },
        open: (rowId) => ({ dialog: 'wifi-configuration', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 110 },
          { id: 'mode', label: 'Mode', width: 70 },
          { id: 'ssid', label: 'SSID', width: 120 },
          { id: 'country', label: 'Country', width: 100 },
          { id: 'channel', label: 'Channel', width: 110 },
          { id: 'security', label: 'Security', width: 110 },
          { id: 'datapath', label: 'Datapath', width: 110 },
        ],
        rows: ({ config }) =>
          config.wifiConfigurations.map((item) =>
            profileRow(item, {
              mode: item.mode ?? '',
              ssid: item.ssid ?? '',
              country: item.country ?? '',
              channel: nameOf(config.wifiChannels, item.channelId),
              security: nameOf(config.wifiSecurities, item.securityId),
              datapath: nameOf(config.wifiDatapaths, item.datapathId),
            }),
          ),
        empty: 'Пока пусто. Здесь лежат общие карточки: SSID плюс выбранные канал, пароль и мост. Готовую карточку выбирают в радио.',
      },
    },
    {
      id: 'channel',
      label: 'Channel',
      diff: 'В v6 канал задавали в самом wlan1: Band, Channel Width и Frequency.',
      list: {
        collection: 'wifiChannels',
        add: { dialog: 'wifi-channel' },
        open: (rowId) => ({ dialog: 'wifi-channel', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 120 },
          { id: 'frequency', label: 'Frequency', width: 90 },
          { id: 'band', label: 'Band', width: 90 },
          { id: 'width', label: 'Width', width: 110 },
          { id: 'skipDfs', label: 'Skip DFS Channels', width: 130 },
        ],
        rows: ({ config }) => config.wifiChannels.map((item) => profileRow(item, { frequency: item.frequency, band: item.band, width: item.width, skipDfs: item.skipDfs })),
        empty: 'Пока пусто: частоту и ширину роутер выберет сам.',
      },
    },
    {
      id: 'security',
      label: 'Security',
      diff: 'В v6 это вкладка Security Profiles.',
      list: {
        collection: 'wifiSecurities',
        add: { dialog: 'wifi-security' },
        open: (rowId) => ({ dialog: 'wifi-security', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 120 },
          { id: 'authTypes', label: 'Authentication Types', width: 220 },
          { id: 'passphrase', label: 'Passphrase', width: 110 },
        ],
        rows: ({ config }) => config.wifiSecurities.map((item) => profileRow(item, { authTypes: item.authTypes.join(', '), passphrase: hidden(item.passphrase) })),
        empty: 'Пока пусто. Здесь лежат пароли от Wi-Fi: без такого профиля сеть останется открытой.',
      },
    },
    { id: 'aaa', label: 'AAA', stub: 'Проверка логинов на сервере RADIUS: свой логин у каждого вместо общего пароля.' },
    {
      id: 'datapath',
      label: 'Datapath',
      diff: 'В v6 такой вкладки нет: Wi-Fi добавляли в мост руками в Bridge > Ports.',
      list: {
        collection: 'wifiDatapaths',
        add: { dialog: 'wifi-datapath' },
        open: (rowId) => ({ dialog: 'wifi-datapath', itemId: rowId }),
        columns: [
          { id: 'name', label: 'Name', width: 120 },
          { id: 'bridge', label: 'Bridge', width: 120 },
          { id: 'vlanId', label: 'VLAN ID', width: 80 },
          { id: 'clientIsolation', label: 'Client Isolation', width: 110 },
        ],
        rows: ({ config }) =>
          config.wifiDatapaths.map((item) =>
            profileRow(item, { bridge: ifaceName(config, item.bridgeId ?? ''), vlanId: item.vlanId === null ? '' : String(item.vlanId), clientIsolation: item.clientIsolation ? 'yes' : '' }),
          ),
        empty: 'Пока пусто: роутер не знает, в какой мост пускать тех, кто подключился по Wi-Fi.',
      },
    },
    { id: 'interworking', label: 'Interworking', stub: 'Hotspot 2.0: телефон сам входит в сеть оператора или заведения. Дома не нужно.' },
    {
      id: 'registration',
      label: 'Registration',
      list: {
        columns: [
          { id: 'iface', label: 'Interface', width: 100 },
          { id: 'ssid', label: 'SSID', width: 120 },
          { id: 'mac', label: 'MAC Address', width: 130 },
          { id: 'uptime', label: 'Uptime', width: 80 },
          { id: 'activity', label: 'Last Activity', width: 90, align: 'right' },
          { id: 'signal', label: 'Signal', width: 60, align: 'right' },
        ],
        rows: registrationRows,
        empty: 'Никого: точка выключена или никто ещё не подключился.',
      },
    },
    { id: 'access-list', label: 'Access List', stub: 'Кого пускать к точке: по MAC, по силе сигнала, по времени. Пусто — пускаем всех, кто знает пароль.' },
    { id: 'provisioning', label: 'Provisioning', stub: 'Правила CAPsMAN: какую конфигурацию получит каждая управляемая точка.', diff: 'В v6 это лежало в отдельном меню CAPsMAN.' },
    { id: 'radios', label: 'Radios', stub: 'Что умеет каждое радио: диапазоны и ширина каналов. Здесь можно проверить, кто из них 5 ГГц, а кто 2,4.' },
  ],
}
