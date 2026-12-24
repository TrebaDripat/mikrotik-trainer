import { addItem, findItem, ifaceById, updateItem } from '@/core/router/edit'
import { effectiveWifi } from '@/core/router/runtime'
import type { Item, ItemOf, RouterConfig } from '@/core/router/types'
import { HOST_IDS, HOSTS } from '@/shared/net/plan'
import type { Ctx, Row } from '../engine/types'
import { newId } from './records'

/** Общее для окон Wireless (v6) и WiFi (v7) и их диалогов. */

// ---------- записи ----------

type NoId<T> = T extends Item ? Omit<T, 'id'> : never
/** Записи этого раздела с именем: интерфейсы и профили. */
type NamedKey = 'ifaces' | 'securityProfiles' | 'wifiConfigurations' | 'wifiSecurities' | 'wifiChannels' | 'wifiDatapaths'

export function loadItem<K extends Exclude<NamedKey, 'ifaces'>>(config: RouterConfig, key: K, itemId: string): Omit<ItemOf<K>, 'id'> | null {
  const item = findItem(config, key, itemId)
  if (!item) return null
  const { id: _id, ...draft } = item
  return draft
}

/** Записать черновик: новую запись или правку готовой. */
export function saveItem<K extends NamedKey>(config: RouterConfig, key: K, prefix: string, itemId: string | null, draft: NoId<ItemOf<K>>): { config: RouterConfig; itemId: string } {
  const item = draft as unknown as Omit<Item, 'id'> & { name: string }
  const name = item.name.trim()
  if (itemId === null) {
    const id = newId(config, prefix)
    return { config: addItem(config, key, { ...item, name, id } as unknown as ItemOf<K>), itemId: id }
  }
  return { config: updateItem(config, key, itemId, { ...item, name } as unknown as Partial<ItemOf<K>>), itemId }
}

/** Закрытое поле: null значит «взять из профиля». Открыл и очистил - снова null. */
export const orNull = <T extends string>(value: T | '' | null): T | null => (value === '' ? null : value)

// ---------- пароли ----------

/** Общий пароль WPA2: от 8 до 63 символов. */
export const goodKey = (key: string): boolean => key.length >= 8 && key.length <= 63

/** В списках WinBox прячет пароль. */
export const hidden = (key: string): string => (key ? '*****' : '')

// ---------- интерфейсы ----------

/** MAC виртуальной точки: адрес радио с изменённым первым байтом, у каждой свой. */
export function virtualMac(config: RouterConfig): string {
  let n = 6
  const mac = () => `4E:5E:0C:AA:BB:${n.toString(16).toUpperCase().padStart(2, '0')}`
  while (config.ifaces.some((iface) => iface.mac === mac())) n++
  return mac()
}

/** Само радио впаяно в роутер, второго такого не создать. Виртуальную точку можно и копировать, и удалять. */
export function noCopyOfRadio(itemId: string | null, { config }: Ctx): ('copy' | 'remove')[] {
  const iface = ifaceById(config, itemId ?? '')
  return (iface?.kind === 'wlan' || iface?.kind === 'wifi') && iface.masterId === null ? ['copy', 'remove'] : []
}

// ---------- строки списков ----------

export const profileRow = (item: Item & { name: string }, cells: Record<string, string>): Row => ({
  id: item.id,
  flags: item.disabled ? 'X' : '',
  comment: item.comment,
  disabled: item.disabled,
  icon: 'row-plain',
  cells: { name: item.name, ...cells },
})

/** Вкладка Registration: кто сейчас подключён по Wi-Fi. */
export const registrationRows = (ctx: Ctx): Row[] =>
  HOST_IDS.flatMap((id): Row[] => {
    const iface = ifaceById(ctx.config, ctx.runtime.hosts[id].portId ?? '')
    if (iface?.kind !== 'wlan' && iface?.kind !== 'wifi') return []
    const ssid = iface.kind === 'wlan' ? iface.ssid : effectiveWifi(ctx.config, iface).ssid
    return [{ id, icon: 'row-wifi', cells: { iface: iface.name, ssid, mac: HOSTS[id].mac, uptime: '00:01:12', activity: '0.120', signal: '-52', signals: '-50/-52', ap: 'no' } }]
  })

/** Пояснение про WinBox 4, одинаковое для всех диалогов Wi-Fi. */
export const WINBOX4_DIALOG = 'Поля те же, но вкладки идут одной прокручиваемой страницей, а закрытое поле открывает кнопка с плюсом. OK и Apply внизу.'
