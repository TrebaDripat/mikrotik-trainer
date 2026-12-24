import { runtimeOf } from '@/core/router/runtime'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { ifaceById } from '@/core/router/edit'
import { runProbe } from '@/core/sim/evaluate'
import type { MapNodeId, ProbeResult } from '@/core/sim/types'
import { NODES, type MapLink } from './scheme'

/** idle - ещё не настроено, ok - работает, broken - работало и сломалось. */
export type NodeState = 'idle' | 'ok' | 'broken'

type Failures = Record<MapNodeId, ProbeResult | null>

const cache = new WeakMap<RouterConfig, Partial<Record<RosVersion, Failures>>>()

/** Первая неудачная проверка каждого узла; null - узел работает. С памятью: о каждой записи истории спрашивают много раз. */
export function nodeFailures(config: RouterConfig, version: RosVersion): Failures {
  const known = cache.get(config) ?? {}
  const failures =
    known[version] ??
    (Object.fromEntries(NODES.map((node) => [node.id, node.probes.map((id) => runProbe(id, config, version)).find((result) => !result.ok) ?? null])) as Failures)
  cache.set(config, { ...known, [version]: failures })
  return failures
}

/**
 * Состояния узлов. Красный только у того, что работало и сломалось после правки ученика, поэтому смотрим в историю изменений.
 * Старт квеста и сброс роутера историю очищают, и прошлые успехи забываются вместе с ней.
 */
export function nodeStates(config: RouterConfig, version: RosVersion, past: RouterConfig[]): Record<MapNodeId, NodeState> {
  const now = nodeFailures(config, version)
  const state = (id: MapNodeId): NodeState => {
    if (now[id] === null) return 'ok'
    return past.some((before) => nodeFailures(before, version)[id] === null) ? 'broken' : 'idle'
  }
  return Object.fromEntries(NODES.map((node) => [node.id, state(node.id)])) as Record<MapNodeId, NodeState>
}

/** В какой сети сейчас провод: цвет показывает, что гость сидит отдельно, а не вместе со всеми. */
export type LinkNet = 'off' | 'wan' | 'lan' | 'guest'

export function linkNet({ to }: MapLink, config: RouterConfig, version: RosVersion): LinkNet {
  if (to === 'internet') return nodeFailures(config, version).router === null ? 'wan' : 'off'
  const host = runtimeOf(config, version).hosts[to]
  if (host.problem !== null) return 'off'
  return ifaceById(config, host.serviceIfaceId ?? '')?.kind === 'vlan' ? 'guest' : 'lan'
}
