import { findItem, updateItem } from '@/core/router/edit'
import type { IpService } from '@/core/router/types'
import { parseCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import { grey } from '../grey'
import { expected } from '../matcher'
import { nameOf } from '../records'

type ServiceDraft = Pick<IpService, 'name' | 'port' | 'availableFrom' | 'disabled'>

export const isSsl = (name: string): boolean => name.endsWith('-ssl')

export const serviceDialog = defineDialog<ServiceDraft>({
  id: 'service',
  title: (_draft, { config }, itemId) => `IP Service <${nameOf(config.services, itemId)}>`,
  collection: 'services',
  without: () => ['copy', 'remove'],
  about: 'Одна дверь в сам роутер: на каком порту она стоит и кому её открывать.',
  winbox4: 'То же место: IP > Services. Вместо кнопок Enable и Disable наверху стоит галочка Enabled.',
  tabs: [
    {
      id: 'service',
      label: 'Service',
      fields: [
        { kind: 'info', key: 'name', label: 'Name', value: (draft) => draft.name, hint: 'Имя службы. Набор служб постоянный: добавить свою или удалить готовую нельзя.' },
        { kind: 'text', key: 'port', label: 'Port', hint: 'Номер двери. Его можно сменить, но пользы мало: программы перебирают все порты подряд и находят новый.' },
        { kind: 'multi', key: 'availableFrom', label: 'Available From', hint: `С каких адресов пускать. Пусто — с любых. Пример: ${PLAN.lanNetwork}. Сначала впиши сеть, в которой сидишь сам. Порт это не прячет: чужой достучится, но роутер сразу закроет соединение.` },
        grey('vrf', 'VRF', 'main', 'В какой таблице маршрутов работает служба. Пока таблица одна, это main.', ['v7']),
        grey('maxSessions', 'Max Sessions', '20', 'Сколько человек могут войти через эту службу одновременно.', ['v7']),
        { kind: 'info', key: 'certificate', label: 'Certificate', when: (draft) => isSsl(draft.name), value: () => 'none', hint: 'Сертификат, которым роутер доказывает, что он настоящий. Без него шифрованная служба работать не сможет.' },
        { kind: 'info', key: 'tlsVersion', label: 'TLS Version', when: (draft) => isSsl(draft.name), value: () => 'any', hint: 'Какие версии шифрования принимать. any — любые.' },
      ],
    },
  ],
  load: (itemId, { config }) => {
    const service = findItem(config, 'services', itemId)
    if (!service) return null
    const { name, port, availableFrom, disabled } = service
    return { name, port, availableFrom, disabled }
  },
  validate: ({ port, availableFrom }) => {
    if (!/^\d+$/.test(port.trim()) || Number(port) < 1 || Number(port) > 65535) return expected('Port', 'integer')
    return availableFrom.some((net) => parseCidr(net) === null) ? expected('Available From', 'ip address') : null
  },
  save: ({ port, availableFrom }, { config }, itemId) => ({ config: updateItem(config, 'services', itemId ?? '', { port: String(Number(port)), availableFrom: availableFrom.map((net) => net.trim()) }), itemId: itemId ?? '' }),
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
