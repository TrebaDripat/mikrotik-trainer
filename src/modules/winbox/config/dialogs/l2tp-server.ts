import type { L2tpServer } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import { plain } from '../options'

const AUTH: L2tpServer['authentication'] = ['mschap2', 'mschap1', 'chap', 'pap']

interface ServerDraft extends L2tpServer {
  oneSession: boolean
  fastPath: boolean
}

const load = (server: L2tpServer): ServerDraft => ({ ...server, oneSession: false, fastPath: false })

/** Настройки одни на роутер: записи «новая» здесь нет, кнопка в окне PPP всегда открывает те же самые. */
export const l2tpServerDialog = defineDialog<ServerDraft>({
  id: 'l2tp-server',
  title: () => 'L2TP Server',
  about: 'Приёмная для тех, кто звонит по L2TP. Сам L2TP ничего не шифрует: за это отвечает IPsec, и его включают здесь же.',
  winbox4: 'То же место: PPP, кнопка L2TP Server в полосе справа.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'check', key: 'enabled', label: 'Enabled', hint: 'Включить приём звонков. Без этой галочки остальные настройки просто лежат.' },
        { kind: 'info', key: 'maxMtu', label: 'Max MTU', value: () => '1450', hint: 'Самый большой пакет внутри туннеля. Меньше обычных 1500: место занимает обёртка.' },
        { kind: 'info', key: 'maxMru', label: 'Max MRU', value: () => '1450', hint: 'То же для пакетов, которые приходят.' },
        { kind: 'closed', key: 'mrru', label: 'MRRU', hint: 'Резать большие пакеты на части и собирать обратно. Обычно выключено.' },
        { kind: 'info', key: 'keepaliveTimeout', label: 'Keepalive Timeout', value: () => '30', hint: 'Сколько секунд тишины терпеть, прежде чем решить, что связь пропала.' },
        { kind: 'select', key: 'defaultProfile', label: 'Default Profile', options: () => plain('default', 'default-encryption'), hint: 'Общие настройки для вошедших, если у логина нет своих. default-encryption — ещё и с шифрованием внутри PPP.' },
        { kind: 'closed', key: 'maxSessions', label: 'Max Sessions', hint: 'Сколько человек пускать одновременно. Пусто — сколько угодно.' },
        { kind: 'checks', key: 'authentication', label: 'Authentication', options: plain(...AUTH), hint: 'Как проверять пароль. mschap2 — самый крепкий из четырёх, Windows его умеет. pap отправляет пароль открытым текстом.' },
        { kind: 'select', key: 'useIpsec', label: 'Use IPsec', options: () => plain('no', 'yes', 'required'), hint: 'Нужно ли шифрование. required — только с ним. yes звучит надёжно, а на деле пускает и тех, кто пришёл без шифра.' },
        { kind: 'text', key: 'ipsecSecret', label: 'IPsec Secret', secret: true, readOnly: (d) => d.useIpsec === 'no', hint: 'Общий ключ, один на всех сотрудников. В Windows он называется «Общий ключ». Это не пароль человека, тот лежит в Secrets.' },
        { kind: 'info', key: 'callerIdType', label: 'Caller ID Type', value: () => 'ip address', hint: 'Что записывать о звонящем. Обычно его внешний адрес.' },
        { kind: 'check', key: 'oneSession', label: 'One Session Per Host', readOnly: true, hint: 'Не больше одного подключения с одного адреса.' },
        { kind: 'check', key: 'fastPath', label: 'Allow Fast Path', readOnly: true, hint: 'Короткая дорога внутри роутера ради скорости. Вместе с IPsec обычно не нужна.' },
      ],
    },
  ],
  create: ({ config }) => load(config.l2tpServer),
  load: (_itemId, { config }) => load(config.l2tpServer),
  validate: () => null,
  save: ({ enabled, defaultProfile, authentication, useIpsec, ipsecSecret }, { config }) => ({
    config: { ...config, l2tpServer: { enabled, defaultProfile, authentication: AUTH.filter((item) => authentication.includes(item)), useIpsec, ipsecSecret } },
    itemId: 'l2tp-server',
  }),
})
