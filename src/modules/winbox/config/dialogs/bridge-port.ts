import { addItem, findItem, ifaceName, nextId, updateItem } from '@/core/router/edit'
import type { BridgePort } from '@/core/router/types'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { ifaceOptions } from '../options'
import { vlanNumberError } from '../records'
import { FRAME_TYPES } from './bridge'

const GREY = { unknownUnicastFlood: true, unknownMulticastFlood: true, broadcastFlood: true, trusted: false, hardwareOffload: true, bpduGuard: false, tagStacking: false }

type PortDraft = Pick<BridgePort, 'ifaceId' | 'bridgeId' | 'frameTypes' | 'ingressFiltering' | 'disabled'> & { pvid: string } & typeof GREY

const bridges = (ctx: Ctx) => ifaceOptions(ctx, (iface) => iface.kind === 'bridge')
const members = (ctx: Ctx) => ifaceOptions(ctx, (iface) => iface.kind !== 'bridge')
/** Порт из настроек или динамический, который v7 добавил сам. */
const portById = (itemId: string, ctx: Ctx) => findItem(ctx.config, 'bridgePorts', itemId) ?? ctx.runtime.bridgePorts.find((port) => port.id === itemId)
const title = (ctx: Ctx, itemId: string | null) => (itemId === null ? 'New Bridge Port' : `Bridge Port <${ifaceName(ctx.config, portById(itemId, ctx)?.ifaceId ?? '')}>`)

export const bridgePortDialog = defineDialog<PortDraft>({
  id: 'bridge-port',
  title: (_draft, ctx, itemId) => title(ctx, itemId),
  collection: 'bridgePorts',
  about: 'Одна запись — один порт, включённый в мост. На General выбирают порт и мост, на VLAN — в какой виртуальной сети он окажется.',
  winbox4: 'Те же поля, но General, STP и VLAN идут одной прокручиваемой страницей.',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        { kind: 'select', key: 'ifaceId', label: 'Interface', options: members, hint: 'Какой порт отдаём мосту. Порт провайдера сюда не добавляют: он должен остаться снаружи.' },
        { kind: 'select', key: 'bridgeId', label: 'Bridge', options: bridges, hint: 'В какой мост. Если мост один, WinBox подставит его сам.' },
        { kind: 'closed', key: 'horizon', label: 'Horizon', hint: 'Порты с одинаковым числом друг друга не видят. Пусто — видят все.' },
        { kind: 'info', key: 'learn', label: 'Learn', value: () => 'auto', hint: 'Запоминать, какие устройства живут за этим портом. auto — решает сам мост.' },
        { kind: 'check', key: 'unknownUnicastFlood', label: 'Unknown Unicast Flood', readOnly: true, hint: 'Если мост ещё не знает, где получатель, отправить копию и сюда. По умолчанию включено.' },
        { kind: 'check', key: 'unknownMulticastFlood', label: 'Unknown Multicast Flood', readOnly: true, hint: 'То же самое для групповых рассылок вроде IPTV.' },
        { kind: 'check', key: 'broadcastFlood', label: 'Broadcast Flood', readOnly: true, hint: 'Пропускать сообщения «всем-всем». На них держатся DHCP и ARP, поэтому галочка стоит.' },
        { kind: 'check', key: 'trusted', label: 'Trusted', readOnly: true, hint: 'За этим портом свой DHCP-сервер, ему можно верить. Имеет смысл вместе с DHCP Snooping на мосту.' },
        { kind: 'check', key: 'hardwareOffload', label: 'Hardware Offload', readOnly: true, hint: 'Пересылать кадры микросхемой свитча, а не процессором. Когда это работает, в списке у порта стоит флаг H.' },
      ],
    },
    {
      id: 'stp',
      label: 'STP',
      fields: [
        { kind: 'info', key: 'priority', label: 'Priority', value: () => '80 hex', hint: 'Какой порт оставить рабочим, если до главного свитча ведут два пути. Меньше число — выше шанс.' },
        { kind: 'info', key: 'pathCost', label: 'Path Cost', value: () => '10', hint: 'Цена дороги через этот порт. Мост выбирает путь подешевле.' },
        { kind: 'info', key: 'internalPathCost', label: 'Internal Path Cost', value: () => '10', hint: 'То же, но внутри одной области MSTP.' },
        { kind: 'info', key: 'edge', label: 'Edge', value: () => 'auto', hint: 'За портом конечное устройство, а не свитч. Такой порт начинает работать сразу.' },
        { kind: 'info', key: 'pointToPoint', label: 'Point To Point', value: () => 'auto', hint: 'Соединены ли свитчи напрямую одним кабелем. auto — мост разберётся сам.' },
        { kind: 'check', key: 'bpduGuard', label: 'BPDU Guard', readOnly: true, hint: 'Отключить порт, если за ним внезапно окажется чужой свитч.' },
      ],
    },
    {
      id: 'vlan',
      label: 'VLAN',
      fields: [
        {
          kind: 'text',
          key: 'pvid',
          label: 'PVID',
          hint: 'Какую метку мост приклеит кадру, который пришёл сюда без метки. Обычный компьютер меток не ставит, поэтому PVID и решает, в каком он VLAN. Работает, только когда на мосту включён VLAN Filtering.',
        },
        {
          kind: 'select',
          key: 'frameTypes',
          label: 'Frame Types',
          options: () => FRAME_TYPES,
          hint: 'Что пускать в порт. admit all — всё. admit only VLAN tagged — только кадры с меткой, для кабеля между свитчами. admit only untagged and priority tagged — только без метки, для обычных устройств.',
        },
        {
          kind: 'check',
          key: 'ingressFiltering',
          label: 'Ingress Filtering',
          hint: 'Не принимать кадр, если его VLAN не записан за этим портом на вкладке VLANs.',
          diff: 'У нового порта в v6 галочка снята, в v7 стоит.',
        },
        { kind: 'check', key: 'tagStacking', label: 'Tag Stacking', readOnly: true, hint: 'Клеить вторую метку поверх первой. Нужно провайдерам, дома не включают.' },
      ],
    },
    { id: 'status', label: 'Status', stub: 'Что порт делает прямо сейчас: его роль в защите от петель и пересылает ли он кадры.' },
  ],
  create: (ctx) => ({ ...GREY, ifaceId: members(ctx)[0]?.value ?? '', bridgeId: bridges(ctx)[0]?.value ?? '', pvid: '1', frameTypes: 'admit all', ingressFiltering: ctx.version === 'v7', disabled: false }),
  load: (itemId, ctx) => {
    const port = portById(itemId, ctx)
    if (!port) return null
    const { ifaceId, bridgeId, pvid, frameTypes, ingressFiltering, disabled } = port
    return { ...GREY, ifaceId, bridgeId, pvid: String(pvid), frameTypes, ingressFiltering, disabled }
  },
  locked: (itemId, ctx) => !findItem(ctx.config, 'bridgePorts', itemId),
  validate: (draft, ctx, itemId) => {
    const what = `${itemId === null ? 'add' : 'change'} ${title(ctx, itemId)}`
    if (draft.bridgeId === '') return `Couldn't ${what} - missing value(s) of argument(s) bridge (6)`
    if (ctx.runtime.bridgePorts.some((port) => port.ifaceId === draft.ifaceId && port.id !== itemId)) return `Couldn't ${what} - device already added as bridge port (6)`
    return vlanNumberError('PVID', draft.pvid, what)
  },
  save: (draft, ctx, itemId) => {
    const { ifaceId, bridgeId, frameTypes, ingressFiltering } = draft
    const fields = { ifaceId, bridgeId, pvid: Number(draft.pvid), frameTypes, ingressFiltering }
    if (itemId !== null) return { config: updateItem(ctx.config, 'bridgePorts', itemId, fields), itemId }
    const id = nextId(ctx.config, 'bridgePorts', 'port')
    return { config: addItem(ctx.config, 'bridgePorts', { ...fields, id, disabled: draft.disabled, comment: '' }), itemId: id }
  },
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
