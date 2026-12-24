import type { ListRef } from '@/core/router/types'
import type { Ctx, Option } from '../engine/types'
import { plain } from './options'
import { byName, nameOf } from './records'

/** Списки интерфейсов, которые роутер держит сам: их не создают и не удаляют. static появился в v7. */
export const builtinLists = ({ version }: Pick<Ctx, 'version'>): string[] => (version === 'v7' ? ['all', 'none', 'dynamic', 'static'] : ['all', 'none', 'dynamic'])

export const listOptions = (ctx: Ctx): Option[] => [...plain(...builtinLists(ctx)), ...byName(ctx.config.ifaceLists)]

/** Discovery Settings: на пустом роутере v7 здесь static, а v6 то же самое пишет как !dynamic. */
export const discoveryOptions = (ctx: Ctx): Option[] => [...listOptions(ctx), ...(ctx.version === 'v6' ? [{ value: 'static', label: '!dynamic' }] : [])]

export const listName = (ctx: Ctx, ref: ListRef): string => (builtinLists(ctx).includes(ref) ? ref : nameOf(ctx.config.ifaceLists, ref))
