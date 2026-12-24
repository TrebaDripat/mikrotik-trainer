import { addItem, findItem, nextId, updateItem } from '@/core/router/edit'
import type { IpAddress } from '@/core/router/types'
import { formatIp, parseCidr, parseIp, subnetOf } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import type { Ctx } from '../../engine/types'
import { expected } from '../matcher'
import { ifaceOptions } from '../options'

type AddressDraft = Pick<IpAddress, 'address' | 'network' | 'ifaceId' | 'disabled'>

/** Запись из настроек или динамическая, полученная от провайдера. */
const addressById = (itemId: string, ctx: Ctx) => ctx.runtime.addresses.find((item) => item.id === itemId)
const title = (ctx: Ctx, itemId: string | null) => (itemId === null ? 'New Address' : `Address <${addressById(itemId, ctx)?.address ?? ''}>`)

/** Как запишет RouterOS: маска есть всегда, без неё подразумевается /32. */
function normalize(text: string): { address: string; network: string } | null {
  const cidr = parseCidr(text)
  return cidr && { address: `${formatIp(cidr.ip)}/${cidr.prefix}`, network: formatIp(subnetOf(cidr.ip, cidr.prefix).network) }
}

export const addressDialog = defineDialog<AddressDraft>({
  id: 'address',
  title: (_draft, ctx, itemId) => title(ctx, itemId),
  collection: 'addresses',
  about: 'Адрес самого роутера в одной из сетей. Для устройств в этой сети он станет шлюзом — дверью наружу.',
  winbox4: 'Те же три поля. Закрытое Network открывают кнопкой «+».',
  tabs: [
    {
      id: 'general',
      label: 'General',
      fields: [
        {
          kind: 'text',
          key: 'address',
          label: 'Address',
          hint: `Адрес вместе с маской: ${PLAN.lanAddress}. Число после косой черты — размер сети. Если его забыть, роутер молча поставит /32: сеть из одного адреса, соседей в ней нет.`,
        },
        {
          kind: 'text',
          key: 'network',
          label: 'Network',
          optional: true,
          hint: 'Начало сети. Оставь закрытым: роутер посчитает сам по маске. А когда меняешь адрес у готовой записи, очисти это поле, иначе в нём может остаться старая сеть.',
        },
        { kind: 'select', key: 'ifaceId', label: 'Interface', options: (ctx) => ifaceOptions(ctx), hint: 'За каким интерфейсом живёт эта сеть. Если порты собраны в мост, выбирают мост, а не отдельный порт.' },
      ],
    },
  ],
  create: (ctx) => ({ address: '', network: '', ifaceId: ifaceOptions(ctx)[0]?.value ?? '', disabled: false }),
  load: (itemId, ctx) => {
    const item = addressById(itemId, ctx)
    return item ? { address: item.address, network: item.network, ifaceId: item.ifaceId, disabled: item.disabled } : null
  },
  locked: (itemId, ctx) => !findItem(ctx.config, 'addresses', itemId),
  validate: (draft, ctx, itemId) => {
    const what = `${itemId === null ? 'add' : 'change'} ${title(ctx, itemId)}`
    const wanted = normalize(draft.address)
    if (!wanted) return expected('Address', 'ip address')
    if (draft.network.trim() !== '' && parseIp(draft.network) === null) return expected('Network', 'ip address')
    const twice = ctx.config.addresses.some((item) => item.id !== itemId && item.ifaceId === draft.ifaceId && item.address === wanted.address)
    return twice ? `Couldn't ${what} - already have such address (6)` : null
  },
  save: (draft, ctx, itemId) => {
    const { address, network } = normalize(draft.address) ?? draft
    const fields = { address, network: draft.network.trim() || network, ifaceId: draft.ifaceId }
    if (itemId !== null) return { config: updateItem(ctx.config, 'addresses', itemId, fields), itemId }
    const id = nextId(ctx.config, 'addresses', 'address')
    return { config: addItem(ctx.config, 'addresses', { ...fields, id, disabled: draft.disabled, comment: '' }), itemId: id }
  },
  status: (draft) => [draft.disabled ? 'disabled' : 'enabled'],
})
