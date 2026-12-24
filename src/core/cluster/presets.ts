import { START } from '@/core/shell/machine'
import { applyText } from './apply'
import { programOf } from './images'
import { MANIFESTS } from './manifests'
import { change, tick } from './tick'
import type { Cluster, KubeNode } from './types'
import { traffic } from './visit'

/** Готовые кластеры: пустой и с работающим магазином. */

const DAY = 86_400_000
const node = (name: string, ip: string): KubeNode => ({ name, ip, up: true, ready: true, lostAt: null, cordoned: false, cpu: 2000, mem: 3800, created: START - 12 * DAY, since: START - 12 * DAY, images: [] })

/** Отдать кластеру манифест из набора магазина; ошибка в нём - ошибка в нашем коде. */
function apply(c: Cluster, file: string) {
  const { err } = applyText(c, MANIFESTS[file] ?? '', file)
  if (err) throw new Error(err)
}

/**
 * Три узла и ни одной программы. shop-1 ещё и управляющий; кластер маленький, поэтому обычные поды на него ставить разрешено.
 * Настройки магазина, api-config и api-secrets, уже лежат: api.yaml заработает сразу.
 */
export function emptyCluster(): Cluster {
  const c: Cluster = { now: START - 12 * DAY, nodes: [{ ...node('shop-1', '10.0.0.11'), control: true }, node('shop-2', '10.0.0.12'), node('shop-3', '10.0.0.13')], deployments: [], replicaSets: [], pods: [], services: [], ingresses: [], configMaps: [], secrets: [], hpas: [], events: [], load: 40, seq: 1 }
  apply(c, 'config.yaml')
  return { ...c, now: START }
}

/** Магазин работает уже три дня: web и api по манифестам, сервисы и вход. */
export function shopCluster(): Cluster {
  const early = change({ ...emptyCluster(), now: START - 3 * DAY }, (c) => {
    for (const file of ['api.yaml', 'web.yaml', 'service.yaml', 'ingress.yaml']) apply(c, file)
  })
  const c = structuredClone(tick(early, 60_000))
  const share = traffic(c)
  for (const pod of c.pods) {
    const program = programOf(pod.spec)
    if (program) pod.mem = Math.round(program.mem[1] + (share.get(pod.name) ?? 0) * program.mem[2])
  }
  // События кластер помнит час, а журнал пусть кончается свежими строками.
  return tick({ ...c, now: START - 120_000, events: [] }, 120_000)
}
