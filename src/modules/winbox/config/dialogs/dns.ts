import { parseIp } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import type { InfoField } from '../../engine/types'
import { expected } from '../matcher'

interface DnsDraft {
  servers: string[]
  allowRemoteRequests: boolean
  verifyDohCertificate: boolean
}

const grey = (key: string, label: string, value: string, hint: string): InfoField<object> => ({ kind: 'info', key, label, value: () => value, hint })
/** Пустые строки остаются, если нажать стрелку и ничего не вписать. */
const filled = (servers: string[]) => servers.map((server) => server.trim()).filter(Boolean)

/** Настройки одни на роутер, поэтому записи «новая» здесь нет: диалог открывается прямо из меню с itemId «dns». */
export const dnsDialog = defineDialog<DnsDraft>({
  id: 'dns',
  title: () => 'DNS Settings',
  about: 'DNS — телефонная книга интернета: превращает имя сайта в адрес. Здесь роутеру говорят, у кого спрашивать имена и отвечать ли на такие вопросы другим.',
  winbox4: 'То же место: IP > DNS. Static и Cache — в полосе справа.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'multi', key: 'servers', label: 'Servers', hint: `У кого роутер спрашивает имена. Можно оставить пустым, если сервер прислал провайдер. Свой вписывают, когда провайдерский подводит: например, ${PLAN.publicDns}.` },
        { kind: 'info', key: 'dynamicServers', label: 'Dynamic Servers', value: (_draft, ctx) => ctx.runtime.dynamicDns.join(', '), hint: 'Серверы, которые прислал провайдер вместе с адресом. Появляются сами, если в DHCP Client стоит Use Peer DNS.' },
        { kind: 'closed', key: 'useDohServer', label: 'Use DoH Server', hint: 'Спрашивать имена через зашифрованное соединение, чтобы провайдер не видел, какие сайты ты открываешь по имени.' },
        { kind: 'check', key: 'verifyDohCertificate', label: 'Verify DoH Certificate', readOnly: true, hint: 'Проверять, что зашифрованный сервер настоящий. Имеет смысл только вместе с Use DoH Server.' },
        {
          kind: 'check',
          key: 'allowRemoteRequests',
          label: 'Allow Remote Requests',
          hint: 'Отвечать на вопросы об именах другим устройствам. Без галочки роутер спрашивает только для себя. Если она стоит, а Firewall пустой, роутер станет отвечать всему интернету.',
        },
        grey('maxUdpPacketSize', 'Max UDP Packet Size', '4096', 'Самый большой ответ, который роутер примет одним пакетом.'),
        grey('queryServerTimeout', 'Query Server Timeout', '2.000 s', 'Сколько ждать один сервер, прежде чем спросить следующий.'),
        grey('queryTotalTimeout', 'Query Total Timeout', '10.000 s', 'Сколько всего ждать ответа на один вопрос.'),
        grey('maxConcurrentQueries', 'Max. Concurrent Queries', '100', 'Сколько вопросов роутер держит в работе одновременно.'),
        grey('maxConcurrentTcpSessions', 'Max. Concurrent TCP Sessions', '20', 'То же для вопросов, которые пришли по TCP.'),
        grey('cacheSize', 'Cache Size', '2048 KiB', 'Сколько памяти отдать под уже узнанные имена.'),
        grey('cacheMaxTtl', 'Cache Max TTL', '7d 00:00:00', 'Дольше этого срока имя не помнят, даже если сайт разрешил.'),
        { kind: 'closed', key: 'cacheUsed', label: 'Cache Used', hint: 'Сколько памяти занято сейчас.' },
      ],
    },
  ],
  load: (_itemId, ctx) => ({ servers: ctx.config.dns.servers, allowRemoteRequests: ctx.config.dns.allowRemoteRequests, verifyDohCertificate: false }),
  validate: (draft) => (filled(draft.servers).some((server) => parseIp(server) === null) ? expected('Servers', 'ip address') : null),
  save: (draft, ctx) => ({ config: { ...ctx.config, dns: { servers: filled(draft.servers), allowRemoteRequests: draft.allowRemoteRequests } }, itemId: 'dns' }),
  buttons: [
    { id: 'static', label: 'Static', run: { stub: `Свои имена для своих адресов. Впишешь camera.lan и ${PLAN.cameraAddress} — и камера откроется по имени, но только если устройства спрашивают имена у роутера.` } },
    { id: 'cache', label: 'Cache', run: { stub: 'Имена, которые роутер уже узнал. Кнопка Flush Cache стирает эту память: помогает, когда сайт переехал на новый адрес, а роутер помнит старый.' } },
  ],
})
