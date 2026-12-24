import { rolloutOf } from '../controllers'
import { podsOf } from '../draft'
import type { StoredId } from '../apply'
import { kindOf } from '../kinds'
import { uidOf } from '../names'
import type { Cluster, ContainerSpec, PodTemplate, Probe } from '../types'
import { cpuText, memText, toBase64 } from '../units'
import { endpointsOf } from '../visit'
import type { Yaml } from '../yaml'
import { ingressAddress, podReady } from './sheets'

/** Объект кластера обратно в манифест: для -o yaml, -o json, jsonpath и kubectl edit. */

type Raw = { [key: string]: Yaml }
/** Без пустых полей: kubectl их не печатает. */
const lean = (raw: { [key: string]: Yaml | undefined }): Raw => Object.fromEntries(Object.entries(raw).filter((pair): pair is [string, Yaml] => pair[1] !== undefined && pair[1] !== null && !(typeof pair[1] === 'object' && Object.keys(pair[1]).length === 0)))
const iso = (at: number) => new Date(at).toISOString().replace('.000Z', 'Z')

const probe = (item: Probe | null | undefined): Raw | undefined => (item ? lean({ failureThreshold: item.failures, httpGet: { path: item.path, port: item.port, scheme: 'HTTP' }, initialDelaySeconds: item.delay || undefined, periodSeconds: item.period, successThreshold: 1, timeoutSeconds: 1 }) : undefined)
const amounts = ({ cpu, mem }: ContainerSpec['limits']) => lean({ cpu: cpu === null ? undefined : cpuText(cpu), memory: mem === null ? undefined : memText(mem) })

export const containerRaw = (spec: ContainerSpec): Raw =>
  lean({
    name: spec.name,
    image: spec.image,
    imagePullPolicy: /:latest$|^[^:]+$/.test(spec.image) ? 'Always' : 'IfNotPresent',
    command: spec.command,
    ports: spec.port === null ? undefined : [lean({ containerPort: spec.port, name: spec.portName, protocol: 'TCP' })],
    env: spec.env.map(({ name, value, from }): Raw => (from ? { name, valueFrom: { [from.kind === 'ConfigMap' ? 'configMapKeyRef' : 'secretKeyRef']: { key: from.key, name: from.name } } } : { name, value: value ?? '' })),
    envFrom: spec.envFrom.map(({ kind, name }) => ({ [kind === 'ConfigMap' ? 'configMapRef' : 'secretRef']: { name } })),
    resources: lean({ limits: amounts(spec.limits), requests: amounts(spec.requests) }),
    readinessProbe: probe(spec.readiness),
    livenessProbe: probe(spec.liveness),
    startupProbe: probe(spec.startup),
  })
const podBody = (spec: ContainerSpec): Raw => ({ containers: [containerRaw(spec)], dnsPolicy: 'ClusterFirst', restartPolicy: 'Always', schedulerName: 'default-scheduler', terminationGracePeriodSeconds: 30 })
const template = (item: PodTemplate): Raw => ({ metadata: lean({ annotations: item.annotations, labels: item.labels }), spec: podBody(item.container) })
const amount = (text: string): Yaml => (text.endsWith('%') ? text : Number(text))

type Body = { labels?: Record<string, string>; annotations?: Record<string, string>; created: number; body: Raw }

const BUILD: { [id in StoredId]: (c: Cluster, name: string) => Body } = {
  pods: (c, name) => {
    const pod = c.pods.find((item) => item.name === name)!
    const state: Raw = pod.running ? { running: { startedAt: iso(pod.startedAt ?? c.now) } } : { waiting: lean({ reason: pod.waiting ?? 'PodInitializing' }) }
    const last = pod.last ? { terminated: { exitCode: pod.last.code, finishedAt: iso(pod.last.at), reason: pod.last.reason, startedAt: iso(pod.lastStart ?? pod.last.at) } } : undefined
    return {
      labels: pod.labels,
      annotations: pod.annotations,
      created: pod.created,
      body: { spec: { ...podBody(pod.spec), ...(pod.node && { nodeName: pod.node }) }, status: lean({ containerStatuses: pod.node ? [lean({ image: pod.spec.image, lastState: last, name: pod.spec.name, ready: podReady(c, pod), restartCount: pod.restarts, state })] : undefined, hostIP: c.nodes.find((node) => node.name === pod.node)?.ip, phase: pod.phase, podIP: pod.ip }) },
    }
  },
  deployments: (c, name) => {
    const dep = c.deployments.find((item) => item.name === name)!
    const { updated, total, ready } = rolloutOf(c, dep)
    const strategy: Raw = dep.strategy.type === 'Recreate' ? { type: 'Recreate' } : { rollingUpdate: { maxSurge: amount(dep.strategy.maxSurge), maxUnavailable: amount(dep.strategy.maxUnavailable) }, type: 'RollingUpdate' }
    return { labels: dep.labels, annotations: { 'deployment.kubernetes.io/revision': String(dep.revision) }, created: dep.created, body: { spec: { progressDeadlineSeconds: dep.deadline ?? 600, replicas: dep.replicas, revisionHistoryLimit: 10, selector: { matchLabels: dep.selector }, strategy, template: template(dep.template) }, status: lean({ availableReplicas: ready || undefined, readyReplicas: ready || undefined, replicas: total || undefined, updatedReplicas: updated || undefined }) } }
  },
  replicasets: (c, name) => {
    const set = c.replicaSets.find((item) => item.name === name)!
    const labels = { ...set.template.labels, 'pod-template-hash': set.hash }
    return { labels, annotations: { 'deployment.kubernetes.io/revision': String(set.revision) }, created: set.created, body: { spec: { replicas: set.replicas, selector: { matchLabels: labels }, template: template({ ...set.template, labels }) }, status: { replicas: podsOf(c, set).length } } }
  },
  services: (c, name) => {
    const item = c.services.find((service) => service.name === name)!
    return { labels: item.labels, created: item.created, body: { spec: lean({ clusterIP: item.clusterIp, ports: [lean({ name: item.portName, nodePort: item.nodePort, port: item.port, protocol: 'TCP', targetPort: item.targetName ?? item.targetPort })], selector: item.selector, sessionAffinity: 'None', type: item.type }), status: { loadBalancer: {} } } }
  },
  ingresses: (c, name) => {
    const item = c.ingresses.find((ingress) => ingress.name === name)!
    const paths = item.rules.map((rule) => ({ backend: { service: { name: rule.service, port: { number: rule.port } } }, path: rule.path, pathType: 'Prefix' }))
    const address = ingressAddress(c, item.created)
    const balancer: Raw = address ? { ingress: [{ ip: address }] } : {}
    return { labels: item.labels, created: item.created, body: { spec: lean({ ingressClassName: item.className || undefined, rules: [lean({ host: item.host || undefined, http: { paths } })], tls: item.tls ? [{ hosts: [item.host], secretName: item.tls }] : undefined }), status: { loadBalancer: balancer } } }
  },
  configmaps: (c, name) => {
    const item = c.configMaps.find((config) => config.name === name)!
    return { labels: item.labels, created: item.created, body: { data: item.data } }
  },
  secrets: (c, name) => {
    const item = c.secrets.find((config) => config.name === name)!
    return { labels: item.labels, created: item.created, body: { data: Object.fromEntries(Object.entries(item.data).map(([key, value]) => [key, toBase64(value)])), type: item.type ?? 'Opaque' } }
  },
  hpas: (c, name) => {
    const item = c.hpas.find((hpa) => hpa.name === name)!
    return { labels: item.labels, created: item.created, body: { spec: { maxReplicas: item.max, metrics: [{ resource: { name: 'cpu', target: { averageUtilization: item.cpu, type: 'Utilization' } }, type: 'Resource' }], minReplicas: item.min, scaleTargetRef: { apiVersion: 'apps/v1', kind: 'Deployment', name: item.deployment } }, status: { currentReplicas: c.deployments.find((dep) => dep.name === item.deployment)?.replicas ?? 0 } } }
  },
  nodes: (c, name) => {
    const node = c.nodes.find((item) => item.name === name)!
    return { labels: { 'kubernetes.io/hostname': node.name }, created: node.created, body: { spec: lean({ unschedulable: node.cordoned || undefined }), status: { addresses: [{ address: node.ip, type: 'InternalIP' }, { address: node.name, type: 'Hostname' }], allocatable: { cpu: cpuText(node.cpu), memory: memText(node.mem), pods: '110' }, conditions: [{ status: node.ready ? 'True' : 'Unknown', type: 'Ready' }] } } }
  },
}

export function objectOf(c: Cluster, id: StoredId, name: string): Raw {
  const { kind, apiVersion } = kindOf(id)
  const { labels, annotations, created, body } = BUILD[id](c, name)
  return { apiVersion, kind, metadata: lean({ annotations, creationTimestamp: iso(created), labels, name, namespace: id === 'nodes' ? undefined : 'default', uid: uidOf(`${kind}/${name}`) }), ...body }
}

/** EndpointSlice собирается из подов: сам по себе он нигде не хранится. */
export function sliceOf(c: Cluster, service: string, name: string): Raw | null {
  const item = c.services.find((known) => known.name === service)
  if (!item) return null
  const found = endpointsOf(c, item)
  return { addressType: 'IPv4', apiVersion: 'discovery.k8s.io/v1', endpoints: found.map(({ pod }) => ({ addresses: [pod.ip], conditions: { ready: pod.ready, serving: pod.ready, terminating: false }, nodeName: pod.node, targetRef: { kind: 'Pod', name: pod.name, namespace: 'default' } })), kind: 'EndpointSlice', metadata: { labels: { 'kubernetes.io/service-name': service }, name, namespace: 'default' }, ports: found.slice(0, 1).map(({ port }) => ({ name: item.portName ?? '', port, protocol: 'TCP' })) }
}

/** {.spec.replicas} и {.items[*].metadata.name}: простая дорога по полям. null - образец сложнее, чем умеем. */
export function jsonPath(root: Yaml, pattern: string): string | null {
  let out = ''
  for (const [, text, path] of pattern.matchAll(/\{\s*(?:"([^"]*)"|([^}]*))\s*\}|[^{]+/g)) {
    if (text !== undefined) out += text.replaceAll('\\n', '\n').replaceAll('\\t', '\t')
    if (path === undefined) continue
    if (!/^(\$?(\.[\w-]+|\[(\d+|\*|'[^']+')\])+)$/.test(path)) return null
    let found: Yaml[] = [root]
    for (const [, field, index] of path.matchAll(/\.([\w-]+)|\[([^\]]+)\]/g)) {
      const key = field ?? index!.replace(/^'|'$/g, '')
      found = found.flatMap((value) => {
        if (value === null || typeof value !== 'object') return []
        if (key === '*') return Object.values(value)
        const next = (value as Raw)[key]
        return next === undefined ? [] : [next]
      })
    }
    out += found.map((value) => (value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value))).join(' ')
  }
  return out
}
