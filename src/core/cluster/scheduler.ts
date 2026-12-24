import { say } from './draft'
import type { Cluster, KubeNode, Pod } from './types'

/** Планировщик выбирает поду узел. Смотрит он только на requests, а не на то, сколько программы едят на самом деле. */

/** Сколько процессора и памяти на узле уже обещано. */
export const promised = (c: Cluster, node: KubeNode) =>
  c.pods
    .filter((pod) => pod.node === node.name && pod.phase !== 'Succeeded' && pod.phase !== 'Failed')
    .reduce((sum, { spec: { requests } }) => ({ cpu: sum.cpu + (requests.cpu ?? 0), mem: sum.mem + (requests.mem ?? 0) }), { cpu: 0, mem: 0 })

/** Почему узел не подходит. hopeless - не поможет, даже если выселить соседей. */
function refusal(c: Cluster, node: KubeNode, pod: Pod): { reasons: string[]; hopeless: boolean } | null {
  if (node.cordoned) return { reasons: ['node(s) were unschedulable'], hopeless: true }
  if (!node.ready) return { reasons: ['node(s) had untolerated taint(s)'], hopeless: true }
  const used = promised(c, node)
  const { cpu, mem } = { cpu: pod.spec.requests.cpu ?? 0, mem: pod.spec.requests.mem ?? 0 }
  const reasons = [...(cpu > 0 && used.cpu + cpu > node.cpu ? ['Insufficient cpu'] : []), ...(mem > 0 && used.mem + mem > node.mem ? ['Insufficient memory'] : [])]
  return reasons.length > 0 ? { reasons, hopeless: cpu > node.cpu || mem > node.mem } : null
}

/** «2 Insufficient cpu, 1 node(s) …»: причины со счётчиками, по алфавиту. */
function counted(reasons: string[]): string {
  const counts = new Map<string, number>()
  for (const reason of reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1)
  return [...counts].map(([reason, count]) => `${count} ${reason}`).sort().join(', ')
}

const AGAIN = 300_000

export function schedule(c: Cluster) {
  for (const pod of c.pods) {
    if (pod.node !== null || pod.deletedAt !== null) continue
    const object = `pod/${pod.name}`
    const refusals = c.nodes.map((node) => refusal(c, node, pod))
    const fitting = c.nodes.filter((_, index) => refusals[index] === null)
    // Копии одной программы разводят по разным узлам, при равенстве берут тот, где свободнее.
    const twins = (node: KubeNode) => c.pods.filter((item) => item.node === node.name && item.deletedAt === null && item.owner !== null && item.owner === pod.owner).length
    const busy = new Map(fitting.map((node) => [node, promised(c, node).cpu / node.cpu]))
    const [best] = fitting.sort((a, b) => twins(a) - twins(b) || busy.get(a)! - busy.get(b)!)
    if (best) {
      pod.node = best.name
      pod.waiting = 'ContainerCreating'
      pod.nextAt = c.now + 1_000
      delete pod.refused
      say(c, object, 'default-scheduler', 'Scheduled', `Successfully assigned default/${pod.name} to ${best.name}`)
      continue
    }
    const all = `0/${c.nodes.length} nodes are available`
    const known = refusals.flatMap((item) => (item ? [item] : []))
    const message = `${all}: ${counted(known.flatMap(({ reasons }) => reasons))}. no new claims to deallocate, preemption: ${all}: ${counted(known.map(({ hopeless }) => (hopeless ? 'Preemption is not helpful for scheduling' : 'No preemption victims found for incoming pod')))}.`
    const said = c.events.findLast((event) => event.object === object && event.reason === 'FailedScheduling')
    if (pod.refused !== message || !said || c.now - said.at >= AGAIN) say(c, object, 'default-scheduler', 'FailedScheduling', message, 'Warning')
    pod.refused = message
  }
}
