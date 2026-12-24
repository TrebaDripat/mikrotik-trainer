import { visibleIfaces } from '@/core/router/edit'
import type { Iface } from '@/core/router/types'
import type { Ctx, Option } from '../engine/types'

/** Интерфейсы для выпадающего списка: только те, что есть в этой версии RouterOS. */
export function ifaceOptions(ctx: Ctx, keep: (iface: Iface) => boolean = () => true): Option[] {
  return visibleIfaces(ctx.config, ctx.version).filter(keep).map((iface) => ({ value: iface.id, label: iface.name }))
}

/** Варианты, у которых значение совпадает с подписью. */
export const plain = (...values: string[]): Option[] => values.map((value) => ({ value, label: value }))
