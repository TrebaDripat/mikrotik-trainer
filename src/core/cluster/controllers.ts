import { podsOf, say, setsOf, terminate } from './draft'
import { nextName, templateHash } from './names'
import type { Cluster, ContainerSpec, Deployment, Pod, ReplicaSet } from './types'

/** Deployment следит за версиями, ReplicaSet - за числом копий. Оба сравнивают просьбу с тем, что есть, и убирают разницу. */

const sumOf = (sets: ReplicaSet[]) => sets.reduce((sum, set) => sum + set.replicas, 0)
const readyIn = (c: Cluster, set: ReplicaSet) => podsOf(c, set).filter((pod) => pod.ready).length

/** На сколько подов можно выйти за просьбу и на сколько просесть: доли округляются вверх и вниз. */
export function roomOf({ strategy, replicas }: Pick<Deployment, 'strategy' | 'replicas'>) {
  const part = (text: string, round: (value: number) => number) => (text.endsWith('%') ? round((replicas * parseFloat(text)) / 100) : Number(text))
  const surge = part(strategy.maxSurge, Math.ceil)
  const unavailable = part(strategy.maxUnavailable, Math.floor)
  // С двумя нулями выкатка не сдвинулась бы никогда, поэтому кластер разрешает просесть на один.
  return { surge, unavailable: surge === 0 && unavailable === 0 ? 1 : unavailable }
}

export interface Rollout {
  /** ReplicaSet нынешней версии. */
  current: ReplicaSet | undefined
  updated: number
  total: number
  ready: number
  complete: boolean
  /** Не продвигается дольше срока. */
  stuck: boolean
}
export function rolloutOf(c: Cluster, dep: Deployment): Rollout {
  const sets = setsOf(c, dep)
  const hash = templateHash(dep.template)
  const current = sets.find((set) => set.hash === hash)
  const pods = sets.flatMap((set) => podsOf(c, set))
  const updated = current ? podsOf(c, current).length : 0
  const ready = pods.filter((pod) => pod.ready).length
  const complete = updated === dep.replicas && pods.length === updated && ready >= dep.replicas
  return { current, updated, total: pods.length, ready, complete, stuck: !complete && dep.rolledOut !== dep.revision && c.now - dep.progressAt > (dep.deadline ?? 600) * 1000 }
}

function resize(c: Cluster, dep: Deployment, set: ReplicaSet, replicas: number) {
  if (set.replicas === replicas) return
  say(c, `deployment/${dep.name}`, 'deployment-controller', 'ScalingReplicaSet', `Scaled ${replicas > set.replicas ? 'up' : 'down'} replica set ${set.name} from ${set.replicas} to ${replicas}`)
  set.replicas = replicas
}

/** Выпуск становится текущим: прежний уходит в историю, а вернувшийся получает новый номер. */
function adopt(c: Cluster, dep: Deployment, set: ReplicaSet) {
  const sets = setsOf(c, dep)
  const before = sets.find((item) => item !== set && item.revision === dep.revision)
  dep.history = [...dep.history.filter((item) => item.revision !== set.revision), ...(before ? [{ revision: before.revision, template: before.template }] : [])]
  set.revision = Math.max(dep.revision, ...sets.map((item) => item.revision)) + 1
  dep.revision = set.revision
  dep.progressAt = c.now
}

function newSet(c: Cluster, dep: Deployment, hash: string) {
  const set: ReplicaSet = { name: `${dep.name}-${hash}`, deployment: dep.name, hash, revision: 0, replicas: 0, template: structuredClone(dep.template), created: c.now }
  c.replicaSets.push(set)
  adopt(c, dep, set)
}

/** Число копий поменяли посреди жизни: разницу делят между живыми выпусками по их доле, а не отдают новому целиком. */
function spread(c: Cluster, dep: Deployment, active: ReplicaSet[]) {
  if (active.length === 1) return resize(c, dep, active[0]!, dep.replicas)
  const was = dep.sized ?? dep.replicas
  const allowed = dep.replicas === 0 ? 0 : dep.replicas + roomOf(dep).surge
  const before = was + roomOf({ ...dep, replicas: was }).surge
  const change = allowed - sumOf(active)
  const order = [...active].sort((a, b) => b.replicas - a.replicas || (change > 0 ? b.created - a.created : a.created - b.created))
  let left = change
  const sizes = order.map((set) => {
    const part = Math.round((set.replicas * allowed) / before) - set.replicas
    const step = change > 0 ? Math.min(part, left) : Math.max(part, left)
    left -= step
    return set.replicas + step
  })
  order.forEach((set, index) => resize(c, dep, set, Math.max(0, sizes[index]! + (index === 0 ? left : 0))))
}

/** Один ход контроллера. true - что-то поменялось, и стоит посмотреть ещё раз. */
function turn(c: Cluster, dep: Deployment): boolean {
  const sets = setsOf(c, dep)
  const hash = templateHash(dep.template)
  const fresh = sets.find((set) => set.hash === hash)
  const active = sets.filter((set) => set.replicas > 0)
  if (dep.sized !== undefined && dep.sized !== dep.replicas && active.length > 0) {
    spread(c, dep, active)
    dep.sized = dep.replicas
    return true
  }
  dep.sized = dep.replicas

  const old = active.filter((set) => set !== fresh)
  if (dep.strategy.type === 'Recreate') {
    for (const set of old) resize(c, dep, set, 0)
    // Новые поды появятся, только когда не останется ни одного старого.
    const names = new Set(sets.filter((set) => set !== fresh).map((set) => set.name))
    if (c.pods.some((pod) => pod.owner !== null && names.has(pod.owner))) return false
  }
  if (!fresh) {
    newSet(c, dep, hash)
    return true
  }
  if (fresh.revision !== dep.revision) adopt(c, dep, fresh)
  const room = roomOf(dep)
  const total = sumOf(sets)
  if (fresh.replicas > dep.replicas) {
    resize(c, dep, fresh, dep.replicas)
    return true
  }
  const add = Math.min(dep.strategy.type === 'Recreate' ? Infinity : dep.replicas + room.surge - total, dep.replicas - fresh.replicas)
  if (add > 0) {
    resize(c, dep, fresh, fresh.replicas + add)
    return true
  }
  if (old.length === 0) return false

  const atLeast = dep.replicas - room.unavailable
  let spare = total - atLeast - (fresh.replicas - readyIn(c, fresh))
  if (spare <= 0) return false
  const byAge = [...old].sort((a, b) => a.created - b.created)
  let moved = false
  const drop = (set: ReplicaSet, count: number) => {
    if (count <= 0) return
    resize(c, dep, set, set.replicas - count)
    moved = true
  }
  // Сначала уходят те, кто и так не работает: из-за них магазин не просядет.
  for (const set of byAge) {
    const sick = Math.min(spare, set.replicas - readyIn(c, set))
    if (sick > 0) spare -= sick
    drop(set, sick)
  }
  let extra = sets.reduce((sum, set) => sum + Math.min(set.replicas, readyIn(c, set)), 0) - atLeast
  for (const set of byAge) {
    const count = Math.min(extra, set.replicas)
    if (count > 0) extra -= count
    drop(set, count)
  }
  return moved
}

/** Для отката хранятся десять прошлых выпусков, остальные забываются. */
function forget(c: Cluster, dep: Deployment) {
  const idle = setsOf(c, dep).filter((set) => set.revision !== dep.revision && set.replicas === 0 && !c.pods.some((pod) => pod.owner === set.name))
  const gone = new Set(idle.sort((a, b) => a.revision - b.revision).slice(0, Math.max(0, idle.length - 10)))
  if (gone.size === 0) return
  c.replicaSets = c.replicaSets.filter((set) => !gone.has(set))
  const lost = new Set([...gone].map((set) => set.revision))
  dep.history = dep.history.filter((item) => !lost.has(item.revision))
}

/** Кого убрать первым: ещё не поставленных, неготовых, тех, у кого на узле есть двойник, и самых молодых. */
function victims(c: Cluster, pods: Pod[]): Pod[] {
  const rank = (pod: Pod) => (pod.node === null ? 0 : pod.phase === 'Pending' ? 1 : pod.ready ? 3 : 2)
  const twins = (pod: Pod) => pods.filter((item) => item.node === pod.node).length
  return [...pods].sort((a, b) => rank(a) - rank(b) || twins(b) - twins(a) || b.created - a.created || b.restarts - a.restarts || c.pods.indexOf(b) - c.pods.indexOf(a))
}

/** Новый под: пока только запись, узел ему выберет планировщик. */
export function addPod(c: Cluster, pod: { name: string; owner: string | null; labels: Record<string, string>; spec: ContainerSpec; annotations?: Record<string, string> }) {
  c.pods.push({ ...pod, spec: structuredClone(pod.spec), node: null, ip: null, phase: 'Pending', waiting: null, running: false, ready: false, restarts: 0, created: c.now, startedAt: null, last: null, nextAt: null, deletedAt: null, cpu: 0, mem: 0, log: [], previousLog: [] })
}

function keepCount(c: Cluster, set: ReplicaSet) {
  const live = podsOf(c, set)
  const object = `replicaset/${set.name}`
  for (let count = live.length; count < set.replicas; count++) {
    const name = nextName(c, set.name)
    addPod(c, { name, owner: set.name, labels: { ...set.template.labels, 'pod-template-hash': set.hash }, spec: set.template.container, ...(set.template.annotations && { annotations: set.template.annotations }) })
    say(c, object, 'replicaset-controller', 'SuccessfulCreate', `Created pod: ${name}`)
  }
  if (live.length <= set.replicas) return
  for (const pod of victims(c, live).slice(0, live.length - set.replicas)) {
    terminate(c, pod)
    say(c, object, 'replicaset-controller', 'SuccessfulDelete', `Deleted pod: ${pod.name}`)
  }
}

export function control(c: Cluster) {
  for (const dep of c.deployments) {
    // Шаг кластера - секунда, а контроллер успевает за неё сделать несколько ходов.
    for (let count = 0; count < 12 && turn(c, dep); count++);
    forget(c, dep)
  }
  for (const set of c.replicaSets) keepCount(c, set)
  for (const dep of c.deployments) {
    const { updated, total, ready, complete } = rolloutOf(c, dep)
    const old = total - updated
    if (complete) dep.rolledOut = dep.revision
    if (!dep.seen || updated > dep.seen.updated || old < dep.seen.old || ready > dep.seen.ready) dep.progressAt = c.now
    dep.seen = { updated, old, ready }
  }
}
