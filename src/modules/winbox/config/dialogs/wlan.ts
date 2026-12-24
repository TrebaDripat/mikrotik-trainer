import { ifaceById } from '@/core/router/edit'
import type { WlanIface } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { ifaceOptions, plain } from '../options'
import { byName, freeName, ifaceNameError, ifaceStatus, ifaceTitle, ifaceWhat, vlanNumberError } from '../records'
import { noCopyOfRadio, saveItem, virtualMac, WINBOX4_DIALOG } from '../wifi-common'

type WlanDraft = Omit<WlanIface, 'id' | 'kind' | 'vlanId'> & {
  /** В поле строка, в настройках роутера число. */
  vlanId: string
  /** Есть в WinBox, но в модели роутера не хранится: галочка только показана. */
  defaultAuthenticate: boolean
}

const isRadio = (draft: WlanDraft) => draft.masterId === null
const is5GHz = (draft: WlanDraft) => draft.band.startsWith('5GHz')
const channels = (from: number, to: number, step: number) => Array.from({ length: (to - from) / step + 1 }, (_, i) => String(from + i * step))

const BANDS_24 = ['2GHz-B', '2GHz-B/G', '2GHz-B/G/N', '2GHz-only-G', '2GHz-only-N', '2GHz-G/N']
const BANDS_5 = ['5GHz-A', '5GHz-A/N', '5GHz-A/N/AC', '5GHz-only-N', '5GHz-only-AC', '5GHz-N/AC']
const WIDTHS_24 = ['5MHz', '10MHz', '20MHz', '20/40MHz Ce', '20/40MHz eC', '20/40MHz XX']
const WIDTHS_5 = [...WIDTHS_24, '20/40/80MHz Ceee', '20/40/80MHz eCee', '20/40/80MHz eeCe', '20/40/80MHz eeeC', '20/40/80MHz XXXX']
const CHANNELS_24 = ['auto', ...channels(2412, 2472, 5)]
const CHANNELS_5 = ['auto', ...channels(5180, 5320, 20), ...channels(5500, 5700, 20)]

/** Колонка и поле Type. */
export const wlanType = (iface: Pick<WlanIface, 'masterId'>): string => (iface.masterId === null ? 'Wireless' : 'Virtual')

export const wlanDialog = defineDialog<WlanDraft>({
  id: 'wlan',
  title: (_draft, ctx, itemId) => ifaceTitle(ctx, itemId),
  collection: 'ifaces',
  without: noCopyOfRadio,
  width: 440,
  about: 'Настройки точки доступа: имя сети, канал и пароль — на вкладке Wireless. У виртуальной точки канала нет, она живёт на чужом радио.',
  winbox4: WINBOX4_DIALOG,
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя интерфейса внутри роутера. Телефоны видят не его, а SSID.' },
        { kind: 'info', key: 'type', label: 'Type', value: (d) => wlanType(d), hint: 'Wireless — сам радиомодуль, в настоящем WinBox рядом в скобках его микросхема. Virtual — ещё одна сеть на том же радио.' },
        { kind: 'info', key: 'mtu', label: 'MTU', value: () => '1500', hint: 'Самый большой пакет, который пройдёт целиком. Для обычной сети это 1500.' },
        { kind: 'info', key: 'l2mtu', label: 'L2 MTU', value: () => '1600', hint: 'Размер кадра вместе со служебными метками, например VLAN.' },
        { kind: 'info', key: 'macAddress', label: 'MAC Address', value: (d) => d.mac, hint: 'Адрес точки в эфире. У радио он заводской, виртуальной точке роутер придумывает его сам.' },
        { kind: 'info', key: 'arp', label: 'ARP', value: () => 'enabled', hint: 'Отвечать ли на вопрос «у кого этот IP?». enabled — обычный режим.' },
      ],
    },
    {
      id: 'wireless',
      label: 'Wireless',
      fields: [
        {
          kind: 'select',
          key: 'mode',
          label: 'Mode',
          options: () => plain('ap bridge', 'bridge', 'station', 'station bridge', 'station pseudobridge', 'wds slave'),
          hint: 'Кем работает радио. ap bridge — точка доступа для телефонов и ноутбуков. bridge — то же, но только для одного клиента. station — роутер сам подключается к чужой сети.',
          diff: 'В v7 режим называется просто ap.',
        },
        {
          kind: 'select',
          key: 'band',
          label: 'Band',
          when: isRadio,
          options: (_ctx, d) => plain(...(is5GHz(d) ? BANDS_5 : BANDS_24)),
          hint: 'Диапазон и поколения Wi-Fi. 2GHz дальше бьёт, 5GHz быстрее, но хуже проходит через стены. Буквы — какие устройства смогут подключиться.',
          diff: 'В v7 диапазон лежит в профиле Channel.',
        },
        {
          kind: 'select',
          key: 'channelWidth',
          label: 'Channel Width',
          when: isRadio,
          options: (_ctx, d) => plain(...(is5GHz(d) ? WIDTHS_5 : WIDTHS_24)),
          hint: 'Ширина полосы. Шире — быстрее, но сильнее мешают соседи. Буквы C и e показывают, с какой стороны от основного канала добавлена полоса.',
          diff: 'В v7 это поле Width в профиле Channel.',
        },
        {
          kind: 'select',
          key: 'frequency',
          label: 'Frequency',
          when: isRadio,
          options: (_ctx, d) => plain(...(is5GHz(d) ? CHANNELS_5 : CHANNELS_24)),
          hint: 'Канал точки в мегагерцах. На 2,4 ГГц не мешают друг другу только 2412, 2437 и 2462 — каналы 1, 6 и 11. auto — роутер выберет сам.',
          diff: 'В v7 частоту вписывают в профиль Channel.',
        },
        { kind: 'text', key: 'ssid', label: 'SSID', hint: 'Имя сети, которое увидят телефоны.', diff: 'В v7 SSID обычно лежит в профиле Configuration.' },
        {
          kind: 'select',
          key: 'masterId',
          label: 'Master Interface',
          when: (d) => !isRadio(d),
          options: (ctx) => ifaceOptions(ctx, (iface) => iface.kind === 'wlan' && iface.masterId === null),
          hint: 'На каком радио живёт виртуальная точка. Канал и ширину она берёт у него.',
        },
        { kind: 'info', key: 'scanList', label: 'Scan List', when: isRadio, value: () => 'default', hint: 'Какие частоты перебирать, когда канал выбирает сам роутер. default — все разрешённые.' },
        { kind: 'info', key: 'wirelessProtocol', label: 'Wireless Protocol', when: isRadio, value: () => 'any', hint: 'Протокол радио. Телефоны понимают только обычный 802.11, а nstreme и nv2 придуманы для связи MikroTik с MikroTik.' },
        {
          kind: 'select',
          key: 'securityProfileId',
          label: 'Security Profile',
          options: ({ config }) => byName(config.securityProfiles),
          hint: 'Каким паролем закрыть сеть. Сами пароли лежат на вкладке Security Profiles. Профиль default на пустом роутере — без пароля.',
          diff: 'В v7 профиль Security выбирают внутри Configuration.',
        },
        { kind: 'info', key: 'wpsMode', label: 'WPS Mode', value: () => 'push button', hint: 'Подключение по кнопке на корпусе вместо пароля.' },
        {
          kind: 'select',
          key: 'vlanMode',
          label: 'VLAN Mode',
          options: () => plain('no tag', 'use service tag', 'use tag'),
          hint: 'Клеить ли метку VLAN прямо в Wi-Fi. no tag — не клеить, номер поставит порт моста (PVID). use tag — клеить число из VLAN ID. Выбирают что-то одно, иначе метка встанет дважды.',
          diff: 'В v7 вместо двух полей одно: VLAN ID в профиле Datapath.',
        },
        { kind: 'text', key: 'vlanId', label: 'VLAN ID', hint: 'Номер VLAN для режима use tag. При no tag роутер на него не смотрит.' },
        { kind: 'closed', key: 'apTxLimit', label: 'Default AP Tx Limit', hint: 'Потолок скорости от роутера к каждому клиенту. Пусто — без ограничения.' },
        { kind: 'closed', key: 'clientTxLimit', label: 'Default Client Tx Limit', hint: 'Потолок скорости от клиента к роутеру. Слушаются его только клиенты MikroTik.' },
        { kind: 'check', key: 'defaultAuthenticate', label: 'Default Authenticate', readOnly: true, hint: 'Пускать всех, кто знает пароль. Без галочки войдут только устройства из Access List. В тренажёре она всегда стоит.' },
        {
          kind: 'check',
          key: 'defaultForward',
          label: 'Default Forward',
          hint: 'Клиенты этой точки видят друг друга. Для гостевой сети галочку обычно снимают.',
          diff: 'В v7 то же делает Client Isolation в Datapath, только наоборот: галочка запрещает.',
        },
        { kind: 'check', key: 'hideSsid', label: 'Hide SSID', hint: 'Не показывать имя в списке сетей. Защиты это не добавляет: имя всё равно можно подслушать в эфире.' },
      ],
    },
    { id: 'ht', label: 'HT', stub: 'Какие антенны работают на приём и передачу. Обычно ничего не меняют.' },
    { id: 'wds', label: 'WDS', stub: 'Связь точек доступа между собой по радио, без кабеля.' },
    { id: 'nstreme', label: 'Nstreme', stub: 'Протокол MikroTik для дальних радиомостов. Телефоны его не понимают.' },
    { id: 'nv2', label: 'NV2', stub: 'Более новый протокол MikroTik для радиомостов. Телефоны его тоже не понимают.' },
    { id: 'status', label: 'Status', stub: 'Что происходит сейчас: на каком канале работает точка, сколько клиентов подключено, какой шум в эфире.' },
    { id: 'traffic', label: 'Traffic', stub: 'График скорости через этот интерфейс прямо сейчас.' },
  ],
  /** Радио в роутер не добавить, поэтому новая запись - всегда виртуальная точка: пункт Virtual у кнопки «+». */
  create: ({ config }) => ({
    name: freeName(config.ifaces, 'wlan'),
    mac: virtualMac(config),
    masterId: 'wlan1',
    mode: 'ap bridge',
    band: '',
    channelWidth: '',
    frequency: '',
    ssid: 'MikroTik',
    securityProfileId: 'sec-profile:default',
    hideSsid: false,
    vlanMode: 'no tag',
    vlanId: '1',
    defaultAuthenticate: true,
    defaultForward: true,
    disabled: false,
    comment: '',
  }),
  load: (itemId, { config }) => {
    const iface = ifaceById(config, itemId)
    if (iface?.kind !== 'wlan') return null
    const { id: _id, kind: _kind, vlanId, ...rest } = iface
    return { ...rest, vlanId: String(vlanId), defaultAuthenticate: true }
  },
  validate: (draft, ctx, itemId) => ifaceNameError(ctx, itemId, draft.name) ?? vlanNumberError('VLAN ID', draft.vlanId, ifaceWhat(ctx, itemId)),
  save: ({ defaultAuthenticate: _shown, vlanId, ...rest }, { config }, itemId) =>
    saveItem(config, 'ifaces', 'vap', itemId, { ...rest, kind: 'wlan', vlanId: Number(vlanId), mac: itemId === null ? virtualMac(config) : rest.mac }),
  buttons: [
    { id: 'advanced-mode', label: 'Advanced Mode', run: { stub: 'Открывает все поля сразу: мощность, скорости, страну. Для домашней сети хватает простого вида. Вернуться можно той же кнопкой, она станет называться Simple Mode.' } },
    { id: 'torch', label: 'Torch', run: { stub: 'Живой трафик на этом интерфейсе: кто, куда и с какой скоростью.' } },
    { id: 'wps-accept', label: 'WPS Accept', run: { stub: 'То же, что кнопка WPS на корпусе: пару минут роутер пускает новое устройство без ввода пароля.' } },
    { id: 'scan', label: 'Scan...', run: { stub: 'Показывает чужие сети вокруг. Пока идёт поиск, подключённые телефоны могут отвалиться.' } },
    { id: 'freq-usage', label: 'Freq. Usage...', run: { stub: 'Насколько занят каждый канал. Так выбирают, где соседей меньше.' } },
    { id: 'reset-configuration', label: 'Reset Configuration', run: { stub: 'Возвращает радио к исходным настройкам: SSID снова MikroTik, а само радио выключено.' } },
  ],
  status: ifaceStatus,
})
