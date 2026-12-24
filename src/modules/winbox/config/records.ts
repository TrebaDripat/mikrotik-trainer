import { ifaceById, visibleIfaces } from '@/core/router/edit'
import { ifaceFlags } from '@/core/router/runtime'
import type { RouterConfig } from '@/core/router/types'
import type { Ctx, Option } from '../engine/types'
import { expected } from './matcher'

/**
 * Имена, номера и ошибки записей: у всех окон одинаковые. Из dialogs и windows здесь ничего не берём:
 * они сами берут отсюда, и получилось бы кольцо импортов.
 */
interface Named {
  id: string
  name: string
}

/** id, который нигде в настройках не упомянут: на удалённую запись ещё могут ссылаться, и новая не должна занять её место. */
export function newId(config: RouterConfig, prefix: string): string {
  const everything = JSON.stringify(config)
  let n = 1
  while (everything.includes(`"${prefix}:${n}"`)) n++
  return `${prefix}:${n}`
}

// ---------- имена ----------

/** bridge1, bridge2 ... - первое свободное: такое имя WinBox подставляет новой записи. */
export function freeName(items: { name: string }[], prefix: string): string {
  let n = 1
  while (items.some((item) => item.name === `${prefix}${n}`)) n++
  return `${prefix}${n}`
}

export const byName = (items: Named[]): Option[] => items.map(({ id, name }) => ({ value: id, label: name }))

/** Имя для колонки. Профиль удалили, а ссылка осталась - WinBox пишет unknown. */
export const nameOf = (items: Named[], id: string | null): string => (id ? (items.find((item) => item.id === id)?.name ?? 'unknown') : '')

/** «New WiFi Channel» или «WiFi Channel <ch-5ghz>». */
export const itemTitle = (kind: string, items: Named[], itemId: string | null): string => (itemId === null ? `New ${kind}` : `${kind} <${nameOf(items, itemId)}>`)

/** Начало текста ошибки: «Couldn't add New WiFi Channel - ...». */
export const itemWhat = (kind: string, items: Named[], itemId: string | null): string => `${itemId === null ? 'add' : 'change'} ${itemTitle(kind, items, itemId)}`

export function nameError(kind: string, items: Named[], itemId: string | null, name: string): string | null {
  const what = itemWhat(kind, items, itemId)
  if (name.trim() === '') return `Couldn't ${what} - name can not be empty (6)`
  return items.some((item) => item.id !== itemId && item.name === name.trim()) ? `Couldn't ${what} - already have ${kind.toLowerCase()} with such name (6)` : null
}

// ---------- интерфейсы ----------

export const ifaceTitle = ({ config }: Ctx, itemId: string | null): string => itemTitle('Interface', config.ifaces, itemId)
export const ifaceWhat = ({ config }: Ctx, itemId: string | null): string => itemWhat('Interface', config.ifaces, itemId)
/** Имя одно на весь роутер: мост не может называться так же, как порт. */
export const ifaceNameError = ({ config, version }: Ctx, itemId: string | null, name: string): string | null => nameError('Interface', visibleIfaces(config, version), itemId, name)

/** Ячейки внизу диалога интерфейса. */
export function ifaceStatus({ disabled }: { disabled: boolean }, ctx: Ctx, itemId: string | null): string[] {
  const iface = itemId === null ? undefined : ifaceById(ctx.config, itemId)
  const flags = iface ? ifaceFlags(ctx.config, ctx.runtime, iface) : ''
  return [disabled ? 'disabled' : 'enabled', flags.includes('R') ? 'running' : '', flags.includes('S') ? 'slave' : '']
}

// ---------- номер VLAN ----------

const PROPERTY = { 'VLAN ID': 'vlan-id', 'VLAN IDs': 'vlan-ids', PVID: 'pvid' }

export const outOfRange = (label: keyof typeof PROPERTY, what: string): string => `Couldn't ${what} - value of ${PROPERTY[label]} out of range (1..4094) (6)`

/** Номер VLAN и PVID: целое от 1 до 4094. */
export function vlanNumberError(label: keyof typeof PROPERTY, text: string, what: string): string | null {
  if (!/^[0-9]+$/.test(text.trim())) return expected(label, 'integer')
  return Number(text) >= 1 && Number(text) <= 4094 ? null : outOfRange(label, what)
}
