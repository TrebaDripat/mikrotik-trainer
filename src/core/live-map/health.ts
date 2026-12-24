import { runtimeOf } from '@/core/router/runtime'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { ifaceById } from '@/core/router/edit'
import { runProbe } from '@/core/sim/evaluate'
import { EXTRA_PROBES } from '@/core/sim/extra'
import type { MapNodeId, ProbeId, ProbeResult } from '@/core/sim/types'
import { NODES, type MapLink, type MapNode } from './scheme'

/** idle - ещё не настроено, ok - работает, broken - работало и сломалось. */
export type NodeState = 'idle' | 'ok' | 'broken'

type Failures = Record<MapNodeId, ProbeResult | null>

/** Какие проверки сейчас относятся к узлу: основные и те, до темы которых ученик уже дошёл. */
export const probesOf = (node: MapNode, config: RouterConfig, version: RosVersion): ProbeId[] => [...node.probes, ...(node.extra ?? []).filter((id) => EXTRA_PROBES[id].applies(config, version))]

const cache = new WeakMap<RouterConfig, Partial<Record<RosVersion, Failures>>>()

/** Первая неудачная проверка каждого узла; null - узел работает. С памятью: о каждой записи истории спрашивают много раз. */
export function nodeFailures(config: RouterConfig, version: RosVersion): Failures {
  const known = cache.get(config) ?? {}
  const failures =
    known[version] ??
    (Object.fromEntries(NODES.map((node) => [node.id, probesOf(node, config, version).map((id) => runProbe(id, config, version)).find((result) => !result.ok) ?? null])) as Failures)
  cache.set(config, { ...known, [version]: failures })
  return failures
}

/** Добавочная проверка (VPN, скорость гостей), которая ещё ни разу не прошла, - это начатое дело, а не поломка. */
const unfinished = (id: ProbeId, version: RosVersion, past: RouterConfig[]) => id in EXTRA_PROBES && !past.some((before) => runProbe(id, before, version).ok)

/** Что у узла сломано: первая проверка, которая не проходит и не относится к начатому делу. */
export function nodeTrouble(node: MapNode, config: RouterConfig, version: RosVersion, past: RouterConfig[]): ProbeResult | null {
  // Самый частый случай, всё работает, известен заранее: историю незачем и смотреть.
  if (nodeFailures(config, version)[node.id] === null) return null
  return probesOf(node, config, version).filter((id) => !unfinished(id, version, past)).map((id) => runProbe(id, config, version)).find((result) => !result.ok) ?? null
}

/**
 * Состояния узлов. Красный только у того, что работало и сломалось после правки ученика, поэтому смотрим в историю изменений.
 * Старт квеста и сброс роутера историю очищают, и прошлые успехи забываются вместе с ней.
 */
export function nodeStates(config: RouterConfig, version: RosVersion, past: RouterConfig[]): Record<MapNodeId, NodeState> {
  const state = (node: MapNode): NodeState => {
    // Узел «Интернет» проверяет ноутбук. Нет адреса у самого ноутбука - виноват не интернет, красить его нечестно.
    if (node.id === 'internet' && !runProbe('laptop-address', config, version).ok) return 'idle'
    const trouble = nodeTrouble(node, config, version, past)
    if (trouble === null) return 'ok'
    return past.some((before) => runProbe(trouble.id, before, version).ok) ? 'broken' : 'idle'
  }
  return Object.fromEntries(NODES.map((node) => [node.id, state(node)])) as Record<MapNodeId, NodeState>
}

/** В какой сети сейчас провод: цвет показывает, что гость сидит отдельно, а не вместе со всеми. */
export type LinkNet = 'off' | 'wan' | 'lan' | 'guest'

export function linkNet({ to }: MapLink, config: RouterConfig, version: RosVersion): LinkNet {
  if (to === 'internet') return nodeFailures(config, version).router === null ? 'wan' : 'off'
  const host = runtimeOf(config, version).hosts[to]
  if (host.problem !== null) return 'off'
  return ifaceById(config, host.serviceIfaceId ?? '')?.kind === 'vlan' ? 'guest' : 'lan'
}
