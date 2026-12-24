import { ifaceById } from '@/core/router/edit'
import type { WireguardIface } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import { expected, isPorts } from '../matcher'
import { freeName, ifaceNameError, ifaceStatus, ifaceTitle, ifaceWhat } from '../records'
import { saveItem } from '../wifi-common'
import { TORCH, TRAFFIC_TAB } from './ether'

interface WireguardDraft {
  name: string
  mtu: string
  listenPort: string
  privateKey: string
  publicKey: string
  disabled: boolean
}

/** Закрытый ключ, который роутер придумал сам. В настройках он пустой: показывать и хранить настоящий секрет тренажёру незачем. */
const MADE_BY_ROUTER = 'aTrainingKeyThatOpensNothingInRealLife00000='
/** Ключ WireGuard: 43 знака и знак равенства. */
export const isKey = (text: string): boolean => /^[A-Za-z0-9+/]{43}=$/.test(text)

export const wireguardDialog = defineDialog<WireguardDraft>({
  id: 'wireguard',
  title: (_draft, ctx, itemId) => ifaceTitle(ctx, itemId),
  collection: 'ifaces',
  about: 'Конец туннеля на стороне роутера. У него есть порт, на котором он ждёт гостей, и пара ключей: закрытый для себя, открытый для других.',
  winbox4: 'Те же поля в меню WireGuard. OK и Apply внизу.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя туннеля. Под ним он появится в списке интерфейсов, и его же выбирают в IP > Addresses и в правилах.' },
        { kind: 'info', key: 'type', label: 'Type', value: () => 'WireGuard', hint: 'Вид интерфейса: туннель WireGuard.' },
        { kind: 'text', key: 'mtu', label: 'MTU', hint: 'Самый большой пакет внутри туннеля. 1420, а не 1500: место нужно ещё для обёртки с шифром.' },
        { kind: 'info', key: 'actualMtu', label: 'Actual MTU', value: (draft, _ctx, itemId) => (itemId === null ? '' : draft.mtu), hint: 'Какой размер работает на самом деле.' },
        { kind: 'text', key: 'listenPort', label: 'Listen Port', hint: `Порт udp, на котором роутер ждёт подключений. ${PLAN.wireguardPort} стоит во всех примерах MikroTik. Этот же порт надо открыть в Firewall.` },
        { kind: 'text', key: 'privateKey', label: 'Private Key', secret: true, hint: 'Закрытый ключ роутера. Оставь пустым: роутер придумает его сам. Никому не отправляй и не показывай.' },
        { kind: 'info', key: 'publicKey', label: 'Public Key', value: (draft) => draft.publicKey, hint: 'Открытый ключ. Появляется после Apply или OK. Его и отдают тому, кто будет подключаться: сам по себе он ничего не открывает.' },
      ],
    },
    { id: 'status', label: 'Status', stub: 'Когда туннель включался и выключался. Подключён ли человек, смотрят не здесь, а на вкладке Peers.' },
    TRAFFIC_TAB,
  ],
  create: ({ config }) => ({ name: freeName(config.ifaces, 'wireguard'), mtu: '1420', listenPort: PLAN.wireguardPort, privateKey: '', publicKey: '', disabled: false }),
  load: (itemId, { config }) => {
    const iface = ifaceById(config, itemId)
    if (iface?.kind !== 'wireguard') return null
    return { name: iface.name, mtu: String(iface.mtu), listenPort: iface.listenPort, privateKey: iface.privateKey || MADE_BY_ROUTER, publicKey: iface.publicKey, disabled: iface.disabled }
  },
  validate: (draft, ctx, itemId) => {
    const badName = ifaceNameError(ctx, itemId, draft.name)
    if (badName) return badName
    if (!/^[0-9]{2,5}$/.test(draft.mtu)) return expected('MTU', 'integer')
    if (!/^[0-9]+$/.test(draft.listenPort) || !isPorts(draft.listenPort)) return expected('Listen Port', 'integer')
    return draft.privateKey && !isKey(draft.privateKey) ? `Couldn't ${ifaceWhat(ctx, itemId)} - invalid private key (6)` : null
  },
  save: ({ mtu, privateKey, ...draft }, { config }, itemId) => {
    const before = itemId === null ? undefined : ifaceById(config, itemId)
    const iface: Omit<WireguardIface, 'id'> = {
      ...draft,
      kind: 'wireguard',
      mac: '',
      mtu: Number(mtu),
      privateKey: privateKey === MADE_BY_ROUTER ? '' : privateKey,
      // Настоящий роутер вычисляет открытый ключ из закрытого, учебный всегда один.
      publicKey: PLAN.routerPublicKey,
      comment: before?.comment ?? '',
    }
    return saveItem(config, 'ifaces', 'wireguard', itemId, iface)
  },
  buttons: [TORCH],
  status: ifaceStatus,
})
