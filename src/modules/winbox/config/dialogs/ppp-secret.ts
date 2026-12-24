import { addItem, findItem, updateItem } from '@/core/router/edit'
import type { PppSecret } from '@/core/router/types'
import { parseIp } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import { expected } from '../matcher'
import { plain } from '../options'
import { freeName, itemTitle, itemWhat, newId } from '../records'

type SecretDraft = Omit<PppSecret, 'id'>
const KIND = 'PPP Secret'

export const pppSecretDialog = defineDialog<SecretDraft>({
  id: 'ppp-secret',
  title: (_draft, { config }, itemId) => itemTitle(KIND, config.pppSecrets, itemId),
  collection: 'pppSecrets',
  about: 'Логин и пароль одного человека для входа по VPN. Уволился — выключи запись, и больше он не войдёт.',
  winbox4: 'То же место: PPP, вкладка Secrets.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Логин. Его человек вводит на своём ноутбуке, поэтому без пробелов и русских букв.' },
        { kind: 'text', key: 'password', label: 'Password', secret: true, hint: 'Пароль этого человека. У каждого свой и длинный: дверь открыта в интернет, и подбирать его будут роботы.' },
        { kind: 'select', key: 'service', label: 'Service', options: () => plain('any', 'async', 'l2tp', 'ovpn', 'pppoe', 'pptp', 'sstp'), hint: 'В какую службу пускает этот логин. any подходит к любой, поэтому лучше выбрать одну нужную.' },
        { kind: 'closed', key: 'callerId', label: 'Caller ID', hint: 'Пускать только с этого внешнего адреса. Сотруднику из дома мешает: адрес у него меняется.' },
        { kind: 'select', key: 'profile', label: 'Profile', options: () => plain('default', 'default-encryption'), hint: 'Набор общих настроек с вкладки Profiles.' },
        { kind: 'text', key: 'localAddress', label: 'Local Address', optional: true, hint: `Адрес роутера внутри туннеля: ${PLAN.vpnGateway}. Возьми свою маленькую сеть, которой нет ни в офисе, ни у гостей.` },
        { kind: 'text', key: 'remoteAddress', label: 'Remote Address', optional: true, hint: `Адрес, который получит этот человек: ${PLAN.vpnClient}. Когда людей много, вместо адреса здесь ставят пул.` },
        { kind: 'closed', key: 'remoteIpv6Prefix', label: 'Remote IPv6 Prefix', versions: ['v7'], hint: 'То же для IPv6.' },
        { kind: 'closed', key: 'routes', label: 'Routes', hint: 'Какие сети живут за этим человеком. Нужно, когда звонит не ноутбук, а роутер другого офиса.' },
        { kind: 'closed', key: 'ipv6Routes', label: 'IPv6 Routes', versions: ['v7'], hint: 'То же для IPv6.' },
        { kind: 'info', key: 'limitBytesIn', label: 'Limit Bytes In', value: () => '0', hint: 'Сколько байт можно передать за одно подключение. 0 — без предела.' },
        { kind: 'info', key: 'limitBytesOut', label: 'Limit Bytes Out', value: () => '0', hint: 'То же в другую сторону.' },
        { kind: 'closed', key: 'lastLoggedOut', label: 'Last Logged Out', hint: 'Когда человек отключился в последний раз.' },
      ],
    },
  ],
  create: ({ config }) => ({ name: freeName(config.pppSecrets, 'ppp'), password: '', service: 'any', profile: 'default', localAddress: '', remoteAddress: '', disabled: false, comment: '' }),
  load: (itemId, { config }) => {
    const item = findItem(config, 'pppSecrets', itemId)
    if (!item) return null
    const { id: _id, ...draft } = item
    return draft
  },
  validate: (draft, { config }, itemId) => {
    if (draft.name.trim() === '') return `Couldn't ${itemWhat(KIND, config.pppSecrets, itemId)} - name can not be empty (6)`
    if (draft.localAddress && parseIp(draft.localAddress) === null) return expected('Local Address', 'ip address')
    if (draft.remoteAddress && parseIp(draft.remoteAddress) === null) return expected('Remote Address', 'ip address')
    return null
  },
  save: (draft, { config }, itemId) => {
    const secret = { ...draft, name: draft.name.trim() }
    if (itemId !== null) return { config: updateItem(config, 'pppSecrets', itemId, secret), itemId }
    const id = newId(config, 'ppp-secret')
    return { config: addItem(config, 'pppSecrets', { ...secret, id }), itemId: id }
  },
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
