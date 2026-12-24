import type { CollectionKey, Iface, ItemOf, RosVersion, RouterConfig } from './types'

/**
 * Правка конфигурации: каждая функция возвращает новый объект, исходный не трогает.
 * id предсказуемы (nat:1, nat:2 ...), поэтому тесты и квесты могут на них опираться.
 */
export function nextId(config: RouterConfig, key: CollectionKey, prefix: string = key): string {
  const used = config[key]
    .map((item) => item.id)
    .filter((id) => id.startsWith(`${prefix}:`))
    .map((id) => Number(id.slice(prefix.length + 1)))
  return `${prefix}:${Math.max(0, ...used.filter(Number.isFinite)) + 1}`
}

export function addItem<K extends CollectionKey>(config: RouterConfig, key: K, item: ItemOf<K>): RouterConfig {
  return { ...config, [key]: [...config[key], item] }
}

export function updateItem<K extends CollectionKey>(config: RouterConfig, key: K, id: string, patch: Partial<ItemOf<K>>): RouterConfig {
  return { ...config, [key]: config[key].map((item) => (item.id === id ? { ...item, ...patch } : item)) }
}

export function removeItem(config: RouterConfig, key: CollectionKey, id: string): RouterConfig {
  return { ...config, [key]: config[key].filter((item) => item.id !== id) }
}

export function findItem<K extends CollectionKey>(config: RouterConfig, key: K, id: string): ItemOf<K> | undefined {
  return (config[key] as ItemOf<K>[]).find((item) => item.id === id)
}

/** Перетаскивание строки: запись id встаёт на место записи beforeId (null - в самый низ). */
export function moveBefore(config: RouterConfig, key: CollectionKey, id: string, beforeId: string | null): RouterConfig {
  const items = [...(config[key] as { id: string }[])]
  const from = items.findIndex((item) => item.id === id)
  if (from < 0 || id === beforeId) return config
  const [moved] = items.splice(from, 1)
  const to = beforeId === null ? items.length : items.findIndex((item) => item.id === beforeId)
  if (!moved || to < 0) return config
  items.splice(to, 0, moved)
  return { ...config, [key]: items }
}

/** Старые wlan существуют только в v6, новые wifi - только в v7: это разные драйверы одного радио. WireGuard появился в v7. */
export function isIfaceVisible(iface: Iface, version: RosVersion): boolean {
  if (iface.kind === 'wlan') return version === 'v6'
  return iface.kind === 'wifi' || iface.kind === 'wireguard' ? version === 'v7' : true
}

export function visibleIfaces(config: RouterConfig, version: RosVersion): Iface[] {
  return config.ifaces.filter((iface) => isIfaceVisible(iface, version))
}

export function ifaceById(config: RouterConfig, id: string): Iface | undefined {
  return config.ifaces.find((iface) => iface.id === id)
}

/** Имя для показа. Пропавший интерфейс WinBox показывает словом unknown. */
export function ifaceName(config: RouterConfig, id: string): string {
  return id === '' ? '' : (ifaceById(config, id)?.name ?? 'unknown')
}

/** «10,20» и «30-32» -> [10, 20, 30, 31, 32] */
export function parseVlanIds(text: string): number[] | null {
  const ids: number[] = []
  for (const piece of text.split(',')) {
    const [fromText = '', toText, extra] = piece.trim().split('-')
    const from = Number(fromText)
    const to = toText === undefined ? from : Number(toText)
    if (!fromText || extra !== undefined || !Number.isInteger(from) || !Number.isInteger(to)) return null
    if (from < 1 || to > 4094 || to < from) return null
    for (let id = from; id <= to; id++) ids.push(id)
  }
  return ids
}
