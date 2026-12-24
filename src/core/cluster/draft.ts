import type { Cluster, Deployment, KubeEvent, KubeNode, Pod, ReplicaSet } from './types'

/** Помощники для тех, кто правит копию кластера внутри одного шага. Снаружи кластер не меняется: копию делают tick и change. */

/** Подходят ли метки под selector. Пустой selector не находит никого. */
export function matches(labels: Record<string, string>, selector: Record<string, string>): boolean {
  const wanted = Object.entries(selector)
  return wanted.length > 0 && wanted.every(([key, value]) => labels[key] === value)
}

/** Записать событие. Такое же, как уже было, не повторяется строкой, а прибавляет счётчик. */
export function say(c: Cluster, object: string, from: string, reason: string, message: string, type: KubeEvent['type'] = 'Normal') {
  const known = c.events.find((event) => event.object === object && event.reason === reason && event.message === message)
  if (!known) return void c.events.push({ at: c.now, type, reason, object, message, count: 1, first: c.now, from })
  known.count++
  known.at = c.now
}

export const nodeOf = (c: Cluster, pod: Pod) => c.nodes.find((node) => node.name === pod.node)
/** Сервер включён и уже загрузился. */
export const isAlive = (c: Cluster, node: KubeNode) => node.up && c.now >= (node.bootAt ?? 0)
/** Управляющая часть на месте: kubectl отвечает, контроллеры и планировщик работают. */
export const brainUp = (c: Cluster) => c.nodes.every((node) => !node.control || isAlive(c, node))

export const setsOf = (c: Cluster, dep: Deployment) => c.replicaSets.filter((set) => set.deployment === dep.name)
/** Живые поды одного ReplicaSet: те, кого удаляют, уже не в счёт. */
export const podsOf = (c: Cluster, set: ReplicaSet) => c.pods.filter((pod) => pod.owner === set.name && pod.deletedAt === null && pod.phase !== 'Succeeded' && pod.phase !== 'Failed')

/** Столько программе нужно, чтобы закончить начатое после вежливой просьбы. */
const GOODBYE = 2_000

/** Начать удаление. Из раздачи под уходит сразу, а исчезает, когда узел подтвердит, что контейнер остановлен. */
export function terminate(c: Cluster, pod: Pod) {
  if (pod.deletedAt !== null) return
  const node = nodeOf(c, pod)
  if (!node) return void (c.pods = c.pods.filter((item) => item !== pod))
  pod.deletedAt = c.now
  pod.wasReady ??= pod.ready
  pod.ready = false
  pod.nextAt = c.now + (pod.running ? GOODBYE : 1_000)
  if (pod.running && isAlive(c, node)) say(c, `pod/${pod.name}`, 'kubelet', 'Killing', `Stopping container ${pod.spec.name}`)
}
