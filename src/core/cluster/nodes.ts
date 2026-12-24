import { isAlive, say, terminate } from './draft'
import type { Cluster } from './types'

/** Потеря и возвращение серверов. Узел сам напоминает о себе; тревогу поднимают, только когда он долго молчит. */

/** Столько тишины терпит кластер: вдруг это просто мигнула сеть. */
const SILENCE = 50_000
/** И столько ещё ждёт, прежде чем создать поды на других узлах. */
const PATIENCE = 300_000
const BOOT = 20_000

/** Сервер выдернули из розетки или включили снова. */
export function power(c: Cluster, name: string, up: boolean) {
  const node = c.nodes.find((item) => item.name === name)
  if (!node || node.up === up) return
  node.up = up
  if (!up) {
    node.lostAt = c.now
    return
  }
  node.bootAt = c.now + BOOT
  // Контейнеры погасли вместе с сервером: после загрузки kubelet поднимет их заново.
  for (const pod of c.pods) {
    if (pod.node !== name || pod.deletedAt !== null || pod.startedAt === null || !pod.running) continue
    pod.running = false
    pod.ready = false
    pod.waiting = 'ContainerCreating'
    pod.cpu = 0
    pod.mem = 0
    pod.last = { code: 255, reason: 'Error', at: node.lostAt ?? c.now, message: 'Сервер выключился' }
    pod.lastStart = pod.startedAt
    pod.previousLog = pod.log
    pod.nextAt = node.bootAt + 1_000
  }
}

export function watchNodes(c: Cluster) {
  for (const node of c.nodes) {
    const object = `node/${node.name}`
    const mine = () => c.pods.filter((pod) => pod.node === node.name && pod.deletedAt === null)
    if (isAlive(c, node)) {
      if (!node.ready) say(c, object, 'kubelet', 'NodeReady', `Node ${node.name} status is now: NodeReady`)
      if (!node.ready || node.lostAt !== null) {
        node.since = c.now
        for (const pod of mine()) delete pod.wasReady
      }
      node.ready = true
      node.lostAt = null
      continue
    }
    if (node.lostAt === null) continue
    const silent = c.now - node.lostAt
    if (node.ready && silent >= SILENCE) {
      node.ready = false
      node.since = c.now
      say(c, object, 'node-controller', 'NodeNotReady', `Node ${node.name} status is now: NodeNotReady`)
      for (const pod of mine()) {
        if (pod.running) say(c, `pod/${pod.name}`, 'node-controller', 'NodeNotReady', 'Node is not ready', 'Warning')
        pod.wasReady = pod.ready
        pod.ready = false
      }
    }
    if (silent >= SILENCE + PATIENCE)
      for (const pod of mine()) {
        say(c, `pod/${pod.name}`, 'taint-eviction-controller', 'TaintManagerEviction', `Marking for deletion Pod default/${pod.name}`)
        terminate(c, pod)
      }
  }
}
