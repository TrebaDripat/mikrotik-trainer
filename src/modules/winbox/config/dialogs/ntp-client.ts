import { askTime } from '@/core/sim/extra/router-care'
import { parseIp } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { expected } from '../matcher'

interface NtpDraft {
  enabled: boolean
  /** v6: серверы по адресу и по имени лежат в разных полях, v7 - в одном списке. */
  primary: string
  secondary: string
  names: string[]
  servers: string[]
}

const EMPTY = '0.0.0.0'
const filled = (items: string[]) => items.map((item) => item.trim()).filter(Boolean)
const works = (ctx: Ctx) => askTime(ctx).trouble === null
const status = (ctx: Ctx) => (!ctx.config.ntp.enabled ? 'stopped' : works(ctx) ? 'synchronized' : 'waiting')

export const ntpClientDialog = defineDialog<NtpDraft>({
  id: 'ntp-client',
  title: (_draft, { version }) => (version === 'v6' ? 'SNTP Client' : 'NTP Client'),
  about: 'Сверяет часы роутера с точным временем из интернета. Включил один раз — и больше о часах не думаешь.',
  winbox4: 'То же место: System > NTP Client.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'check', key: 'enabled', label: 'Enabled', hint: 'Включить сверку. С завода галочка снята.' },
        { kind: 'info', key: 'mode', label: 'Mode', value: () => 'unicast', hint: 'unicast — роутер сам спрашивает время у сервера. Остальные способы нужны в особых сетях.' },
        { kind: 'text', key: 'primary', label: 'Primary NTP Server', versions: ['v6'], hint: `Сервер по адресу. ${EMPTY} — не задан: имя удобнее, оно в поле ниже.` },
        { kind: 'text', key: 'secondary', label: 'Secondary NTP Server', versions: ['v6'], hint: 'Запасной сервер, тоже по адресу.' },
        { kind: 'multi', key: 'names', label: 'Server DNS Names', versions: ['v6'], hint: `Сервер по имени: ${PLAN.ntpServer}. За этим именем тысячи серверов по всему миру, какой-нибудь да ответит.`, diff: 'В v7 адреса и имена пишут в одно поле NTP Servers.' },
        { kind: 'multi', key: 'servers', label: 'NTP Servers', versions: ['v7'], hint: `У кого спрашивать время, по имени или по адресу: ${PLAN.ntpServer}. За этим именем тысячи серверов по всему миру.`, diff: 'В v6 имена писали отдельно, в Server DNS Names.' },
        { kind: 'closed', key: 'vrf', label: 'VRF', versions: ['v7'], hint: 'Через какую таблицу маршрутов идти. Обычно main.' },
        { kind: 'closed', key: 'dynamicServers', label: 'Dynamic Servers', versions: ['v6'], hint: 'Серверы времени, которые прислал провайдер.' },
        { kind: 'info', key: 'lastUpdate', label: 'Last Update From', versions: ['v6'], value: (_draft, ctx) => (works(ctx) ? (ctx.config.ntp.servers[0] ?? '') : ''), hint: 'Кто ответил в последний раз. Поле заполнено — часы сверены: отдельного слова об успехе в v6 нет.' },
        { kind: 'info', key: 'status', label: 'Status', versions: ['v7'], value: (_draft, ctx) => status(ctx), hint: 'synchronized — часы сверены. waiting — ни один сервер пока не ответил. stopped — сверка выключена.' },
        { kind: 'info', key: 'syncedServer', label: 'Synced Server', versions: ['v7'], value: (_draft, ctx) => (works(ctx) ? (ctx.config.ntp.servers[0] ?? '') : ''), hint: 'С кем сверились.' },
        { kind: 'closed', key: 'syncedStratum', label: 'Synced Stratum', versions: ['v7'], hint: 'Сколько ступенек до атомных часов. Чем меньше, тем точнее.' },
        { kind: 'closed', key: 'systemOffset', label: 'System Offset', versions: ['v7'], hint: 'На сколько часы роутера расходятся с сервером.' },
      ],
    },
  ],
  load: (_itemId, { config }) => {
    const { enabled, servers } = config.ntp
    const [primary = EMPTY, secondary = EMPTY] = servers.filter((item) => parseIp(item) !== null)
    return { enabled, primary, secondary, names: servers.filter((item) => parseIp(item) === null), servers }
  },
  validate: (draft, { version }) => {
    if (version === 'v7') return null
    if (parseIp(draft.primary || EMPTY) === null) return expected('Primary NTP Server', 'ip address')
    return parseIp(draft.secondary || EMPTY) === null ? expected('Secondary NTP Server', 'ip address') : null
  },
  save: ({ enabled, primary, secondary, names, servers }, { config, version }) => {
    const chosen = version === 'v7' ? filled(servers) : [...filled([primary, secondary]).filter((item) => item !== EMPTY), ...filled(names)]
    return { config: { ...config, ntp: { enabled, servers: chosen } }, itemId: 'ntp-client' }
  },
  buttons: [
    { id: 'servers', label: 'Servers', versions: ['v7'], run: { stub: 'Тот же список серверов, но с подробностями по каждому.' } },
    { id: 'peers', label: 'Peers', versions: ['v7'], run: { stub: 'Кто из серверов отвечает и насколько его часы расходятся с нашими.' } },
  ],
})
