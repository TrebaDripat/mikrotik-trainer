import type { WifiChannel } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { plain } from '../options'
import { freeName, itemTitle, nameError } from '../records'
import { loadItem, saveItem, WINBOX4_DIALOG } from '../wifi-common'

type ChannelDraft = Omit<WifiChannel, 'id'>

const KIND = 'WiFi Channel'

export const wifiChannelDialog = defineDialog<ChannelDraft>({
  id: 'wifi-channel',
  title: (_draft, { config }, itemId) => itemTitle(KIND, config.wifiChannels, itemId),
  collection: 'wifiChannels',
  about: 'Место в эфире: частота, поколение Wi-Fi и ширина полосы. Что оставить пустым, роутер выберет сам.',
  winbox4: WINBOX4_DIALOG,
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Название профиля. Удобно, когда по нему сразу виден диапазон.' },
        {
          kind: 'text',
          key: 'frequency',
          label: 'Frequency',
          optional: true,
          suffix: 'MHz',
          hint: 'Середина основного канала. 5180 — это канал 36, 2412 — канал 1. Пусто — роутер выберет сам.',
          diff: 'В v6 частоту задавали прямо в wlan1.',
        },
        {
          kind: 'select',
          key: 'band',
          label: 'Band',
          optional: true,
          options: () => plain('2ghz-g', '2ghz-n', '2ghz-ax', '5ghz-a', '5ghz-n', '5ghz-ac', '5ghz-ax'),
          hint: 'Диапазон и поколение Wi-Fi: n — Wi-Fi 4, ac — Wi-Fi 5, ax — Wi-Fi 6. Устройства постарше тоже подключатся.',
          diff: 'В v6 писали иначе: 2GHz-B/G/N, 5GHz-A/N/AC.',
        },
        {
          kind: 'select',
          key: 'width',
          label: 'Width',
          optional: true,
          options: () => plain('20mhz', '20/40mhz', '20/40mhz-Ce', '20/40mhz-eC', '20/40/80mhz'),
          hint: 'Ширина полосы. Шире — быстрее, но сильнее мешают соседи. 20/40/80mhz значит «до 80».',
          diff: 'В v6 поле называлось Channel Width.',
        },
        {
          kind: 'select',
          key: 'skipDfs',
          label: 'Skip DFS Channels',
          optional: true,
          options: () => plain('10min CAC', 'all', 'disabled'),
          hint: 'На части каналов 5 ГГц роутер сначала слушает, нет ли рядом радара, и только потом включает сеть. all — обходить такие каналы, 10min CAC — обходить только самые долгие.',
        },
        { kind: 'closed', key: 'reselectInterval', label: 'Reselect Interval', hint: 'Как часто искать канал посвободнее. Пусто — выбирать только при включении.' },
      ],
    },
  ],
  create: ({ config }) => ({ name: freeName(config.wifiChannels, 'channel'), frequency: '', band: '', width: '', skipDfs: '', disabled: false, comment: '' }),
  load: (itemId, { config }) => loadItem(config, 'wifiChannels', itemId),
  validate: (draft, { config }, itemId) => nameError(KIND, config.wifiChannels, itemId, draft.name),
  save: (draft, { config }, itemId) => saveItem(config, 'wifiChannels', 'wifi-ch', itemId, draft),
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
