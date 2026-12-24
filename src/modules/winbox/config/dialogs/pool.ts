import { addItem, findItem, nextId, updateItem } from '@/core/router/edit'
import type { IpPool } from '@/core/router/types'
import { parseRanges } from '@/shared/net/ip'
import { defineDialog } from '../../engine/define'
import { expected } from '../matcher'
import { freeName } from '../records'

type PoolDraft = Omit<IpPool, 'id'>

export const poolDialog = defineDialog<PoolDraft>({
  id: 'pool',
  title: (draft, ctx, itemId) => (itemId === null ? 'New IP Pool' : `IP Pool <${findItem(ctx.config, 'pools', itemId)?.name ?? draft.name}>`),
  collection: 'pools',
  without: () => ['disable'],
  about: 'Запас адресов: от какого до какого. Сам по себе ничего не раздаёт, из него берёт DHCP-сервер.',
  tabs: [
    {
      id: 'pool',
      label: 'Pool',
      fields: [
        { kind: 'text', key: 'name', label: 'Name', hint: 'Имя для себя. По нему пул выбирают в DHCP-сервере. Мастер DHCP Setup называет свой dhcp_pool0.' },
        { kind: 'text', key: 'ranges', label: 'Addresses', hint: 'Первый и последний адрес через дефис: 192.168.88.100-192.168.88.254. Адрес роутера сюда не входит.' },
        { kind: 'info', key: 'nextPool', label: 'Next Pool', value: () => 'none', hint: 'Из какого пула брать, когда этот кончится. Обычно none.' },
      ],
    },
  ],
  create: (ctx) => ({ name: freeName(ctx.config.pools, 'pool'), ranges: '', disabled: false, comment: '' }),
  load: (itemId, ctx) => {
    const pool = findItem(ctx.config, 'pools', itemId)
    if (!pool) return null
    const { id: _id, ...draft } = pool
    return draft
  },
  validate: (draft, ctx, itemId) => {
    if (parseRanges(draft.ranges) === null) return expected('Addresses', 'ip address')
    const taken = ctx.config.pools.some((pool) => pool.id !== itemId && pool.name === draft.name)
    return taken ? `Couldn't ${itemId === null ? 'add New IP Pool' : `change IP Pool <${draft.name}>`} - pool with such name exists (6)` : null
  },
  save: (draft, ctx, itemId) => {
    if (itemId !== null) return { config: updateItem(ctx.config, 'pools', itemId, draft), itemId }
    const id = nextId(ctx.config, 'pools', 'pool')
    return { config: addItem(ctx.config, 'pools', { ...draft, id }), itemId: id }
  },
})
