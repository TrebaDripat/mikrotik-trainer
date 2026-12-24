import { podsOf, say, setsOf } from './draft'
import type { Cluster } from './types'

/** Автомат, который меняет число копий по загрузке процессора. Проверяет раз в 15 секунд. */
const PERIOD = 15_000
/** Вниз - не раньше, чем тихо было столько времени подряд. */
const CALM = 300_000

export function autoscale(c: Cluster) {
  if (c.now % PERIOD !== 0) return
  for (const hpa of c.hpas) {
    const object = `horizontalpodautoscaler/${hpa.name}`
    const tell = (reason: string, message: string, type?: 'Warning') => say(c, object, 'horizontal-pod-autoscaler', reason, message, type)
    const dep = c.deployments.find((item) => item.name === hpa.deployment)
    if (!dep) {
      hpa.measured = null
      tell('FailedGetScale', `deployments/scale.apps "${hpa.deployment}" not found`, 'Warning')
      continue
    }
    if (dep.replicas === 0) continue
    const pods = setsOf(c, dep).flatMap((set) => podsOf(c, set)).filter((pod) => pod.ready)
    const blind = pods.find((pod) => !pod.spec.requests.cpu)
    if (blind || pods.length === 0) {
      hpa.measured = null
      tell('FailedGetResourceMetric', blind ? `failed to get cpu utilization: missing request for cpu in container ${blind.spec.name} of Pod ${blind.name}` : 'failed to get cpu utilization: did not receive metrics for targeted pods (pods might be unready)', 'Warning')
      continue
    }
    hpa.measured = Math.floor((100 * pods.reduce((sum, pod) => sum + pod.cpu, 0)) / pods.reduce((sum, pod) => sum + (pod.spec.requests.cpu ?? 0), 0))
    const now = dep.replicas
    const ratio = hpa.measured / hpa.cpu
    // Меньше десятой доли разницы - не повод дёргаться. И не прибавлять, пока не встала прошлая прибавка.
    const raw = Math.abs(ratio - 1) <= 0.1 ? now : Math.ceil(pods.length * ratio)
    const aim = Math.min(hpa.max, Math.max(hpa.min, raw > now && pods.length < now ? now : raw))
    hpa.wanted = [...(hpa.wanted ?? [{ at: c.now, count: now }]), { at: c.now, count: aim }].filter((item) => c.now - item.at < CALM)
    const calm = aim < now ? Math.min(now, Math.max(...hpa.wanted.map((item) => item.count))) : Math.min(aim, Math.max(now * 2, now + 4))
    const count = Math.min(hpa.max, Math.max(hpa.min, calm))
    if (count === now) continue
    dep.replicas = count
    const why = now > hpa.max ? 'Current number of replicas above Spec.MaxReplicas' : now < hpa.min ? 'Current number of replicas below Spec.MinReplicas' : count > now ? 'cpu resource utilization (percentage of request) above target' : 'All metrics below target'
    tell('SuccessfulRescale', `New size: ${count}; reason: ${why}`)
  }
}
