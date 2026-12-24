import { table } from '@/core/shell/format'
import type { Result } from '@/core/shell/types'
import { rolloutOf, roomOf } from '../controllers'
import { nodeOf, setsOf } from '../draft'
import type { KindId } from '../kinds'
import { fnv, hexOf, suffix } from '../names'
import { promised } from '../scheduler'
import type { Cluster, ContainerSpec, Deployment, Hpa, KubeNode, Pod, Probe, Service } from '../types'
import { cpuText, memText } from '../units'
import { readyOf } from '../visit'
import { absent, age, picker, refuse, reply, targetsOf, type Call } from './call'
import { eventsOf, spanOf } from './events'
import { podReady, sheetOf } from './sheets'

/** kubectl describe: подробный рассказ об одном объекте. Самое полезное внизу, в событиях. */

export const when = (at: number) => new Date(at).toUTCString().replace('GMT', '+0000')
/** Подпись и значение; список печатается столбиком. */
function field(name: string, value: string | string[], width: number, indent = 0): string {
  const [first = '', ...rest] = typeof value === 'string' ? [value] : value
  return `${`${' '.repeat(indent)}${name}:`.padEnd(indent + width)}${first}\n${rest.map((line) => `${' '.repeat(indent + width)}${line}\n`).join('')}`
}
const indented = (text: string, indent: number) => text.replace(/^(?=.)/gm, ' '.repeat(indent))
const pairs = (labels: Record<string, string> = {}, sign = '=') => (Object.keys(labels).length > 0 ? Object.entries(labels).map((pair) => pair.join(sign)).sort() : ['<none>'])

function eventsText(c: Cluster, object: string, width: number): string {
  const events = eventsOf(c, object)
  if (events.length === 0) return field('Events', '<none>', width)
  const rows = events.map((event) => [event.type, event.reason, spanOf(c, event), event.from ?? '', event.message])
  return `Events:\n${indented(table([['Type', 'Reason', 'Age', 'From', 'Message'], ['----', '------', '----', '----', '-------'], ...rows], { gap: 2 }), 2)}`
}

const probeText = ({ path, port, delay, period, failures }: Probe) => `http-get http://:${port}${path} delay=${delay}s timeout=1s period=${period}s successThreshold=1 failureThreshold=${failures}`
const amounts = (name: string, { cpu, mem }: ContainerSpec['limits']) => (cpu === null && mem === null ? '' : `    ${name}:\n${cpu === null ? '' : field('cpu', cpuText(cpu), 9, 6)}${mem === null ? '' : field('memory', memText(mem), 9, 6)}`)

/** Настройки контейнера: одинаково у пода и в шаблоне Deployment. */
function settings(spec: ContainerSpec, width: number): string {
  const line = (name: string, value: string) => field(name, value, width, 4)
  const env = spec.env.map(({ name, value, from }) => [`${name}:`, from ? `<set to the key '${from.key}' ${from.kind === 'ConfigMap' ? 'of config map' : 'in secret'} '${from.name}'>  Optional: false` : (value ?? '')])
  return [
    amounts('Limits', spec.limits),
    amounts('Requests', spec.requests),
    ...([['Liveness', spec.liveness], ['Readiness', spec.readiness], ['Startup', spec.startup]] as const).map(([name, probe]) => (probe ? line(name, probeText(probe)) : '')),
    spec.envFrom.length > 0 ? `    Environment Variables from:\n${indented(table(spec.envFrom.map(({ kind, name }) => [name, kind, 'Optional: false']), { gap: 2 }), 6)}` : '',
    env.length > 0 ? `    Environment:\n${indented(table(env, { gap: 2 }), 6)}` : line('Environment', '<none>'),
  ].join('')
}
const portText = ({ port }: ContainerSpec) => (port === null ? '<none>' : `${port}/TCP`)

export function describePod(c: Cluster, pod: Pod): string {
  const node = nodeOf(c, pod)
  const top = (name: string, value: string | string[]) => field(name, value, 18)
  const inner = (name: string, value: string) => field(name, value, 16, 4)
  const deep = (name: string, value: string) => field(name, value, 14, 6)
  const { spec, last } = pod
  const ended = last ? deep('Reason', last.code === 255 ? 'Unknown' : last.reason) + deep('Exit Code', String(last.code)) + deep('Started', when(pod.lastStart ?? last.at)) + deep('Finished', when(last.at)) : ''
  const state = pod.running ? inner('State', 'Running') + deep('Started', when(pod.startedAt ?? c.now)) : pod.waiting || !last ? inner('State', 'Waiting') + deep('Reason', pod.waiting ?? 'ContainerCreating') : inner('State', 'Terminated') + ended
  const image = pod.startedAt === null ? '' : `${spec.image.split(':')[0]}@sha256:${hexOf(spec.image, 64)}`
  const token = `kube-api-access-${suffix(fnv(pod.name))}`
  const yes = (value: boolean) => (value ? 'True' : 'False')
  const { requests, limits } = spec
  const none = [requests.cpu, requests.mem, limits.cpu, limits.mem].every((item) => item === null)
  const qos = none ? 'BestEffort' : limits.cpu !== null && limits.mem !== null && requests.cpu === limits.cpu && requests.mem === limits.mem ? 'Guaranteed' : 'Burstable'
  const conditions = pod.node === null ? [['PodScheduled', 'False']] : [['PodReadyToStartContainers', yes(pod.ip !== null)], ['Initialized', 'True'], ['Ready', yes(pod.ready)], ['ContainersReady', yes(podReady(c, pod))], ['PodScheduled', 'True']]
  return [
    top('Name', pod.name) + top('Namespace', 'default') + top('Priority', '0') + top('Service Account', 'default'),
    top('Node', node ? `${node.name}/${node.ip}` : '<none>') + (node ? top('Start Time', when(pod.created)) : ''),
    top('Labels', pairs(pod.labels)) + top('Annotations', pairs(pod.annotations, ': ')),
    pod.deletedAt === null ? top('Status', pod.phase) : `${top('Status', `Terminating (lasts ${age(c.now - pod.deletedAt)})`)}Termination Grace Period:  30s\n`,
    top('IP', pod.ip ?? '') + (pod.ip ? `IPs:\n  IP:           ${pod.ip}\n` : top('IPs', '<none>')),
    pod.owner ? `Controlled By:  ReplicaSet/${pod.owner}\n` : '',
    `Containers:\n  ${spec.name}:\n`,
    pod.node === null ? '' : inner('Container ID', pod.startedAt === null ? '' : `containerd://${hexOf(`${pod.name} ${pod.startedAt}`, 64)}`),
    inner('Image', spec.image) + (pod.node === null ? '' : inner('Image ID', image)),
    inner('Port', portText(spec)) + inner('Host Port', spec.port === null ? '<none>' : '0/TCP'),
    pod.node === null ? '' : state + (last && (pod.running || pod.waiting) ? inner('Last State', 'Terminated') + ended : '') + inner('Ready', yes(podReady(c, pod))) + inner('Restart Count', String(pod.restarts)),
    settings(spec, 16),
    `    Mounts:\n      /var/run/secrets/kubernetes.io/serviceaccount from ${token} (ro)\n`,
    `Conditions:\n${indented(table([['Type', 'Status'], ...conditions], { gap: 3 }), 2)}`,
    `Volumes:\n  ${token}:\n    Type:                    Projected (a volume that contains injected data from multiple sources)\n    TokenExpirationSeconds:  3607\n    ConfigMapName:           kube-root-ca.crt\n    Optional:                false\n    DownwardAPI:             true\n`,
    field('QoS Class', qos, 29) + field('Node-Selectors', '<none>', 29),
    field('Tolerations', ['node.kubernetes.io/not-ready:NoExecute op=Exists for 300s', 'node.kubernetes.io/unreachable:NoExecute op=Exists for 300s'], 29),
    eventsText(c, `pod/${pod.name}`, 29),
  ].join('')
}

/** Шаблон пода: в describe deployment и в rollout history --revision. */
export const templateText = (template: Deployment['template'], hash?: string) =>
  [
    `Pod Template:\n${field('Labels', pairs({ ...template.labels, ...(hash && { 'pod-template-hash': hash }) }), 9, 2)}`,
    template.annotations ? field('Annotations', pairs(template.annotations, ': '), 14, 2) : '',
    `  Containers:\n   ${template.container.name}:\n`,
    field('Image', template.container.image, 14, 4) + field('Port', portText(template.container), 14, 4) + field('Host Port', template.container.port === null ? '<none>' : '0/TCP', 14, 4),
    settings(template.container, 14),
    field('Mounts', '<none>', 14, 4) + field('Volumes', '<none>', 17, 2) + field('Node-Selectors', '<none>', 17, 2) + field('Tolerations', '<none>', 17, 2),
  ].join('')

function describeDeployment(c: Cluster, dep: Deployment): string {
  const { current, updated, total, ready, complete, stuck } = rolloutOf(c, dep)
  const { unavailable } = roomOf(dep)
  const top = (name: string, value: string | string[]) => field(name, value, 24)
  const enough = ready >= dep.replicas - unavailable
  const done = complete || dep.rolledOut === dep.revision
  const old = setsOf(c, dep).filter((set) => set !== current && set.replicas > 0)
  const setText = (set: { name: string; replicas: number }) => `${set.name} (${c.pods.filter((pod) => pod.owner === set.name && pod.deletedAt === null).length}/${set.replicas} replicas created)`
  return [
    top('Name', dep.name) + top('Namespace', 'default') + top('CreationTimestamp', when(dep.created)) + top('Labels', pairs(dep.labels)) + top('Annotations', `deployment.kubernetes.io/revision: ${dep.revision}`) + top('Selector', pairs(dep.selector).join(',')),
    top('Replicas', `${dep.replicas} desired | ${updated} updated | ${total} total | ${ready} available | ${Math.max(0, total - ready)} unavailable`),
    top('StrategyType', dep.strategy.type) + top('MinReadySeconds', '0'),
    dep.strategy.type === 'RollingUpdate' ? top('RollingUpdateStrategy', `${dep.strategy.maxUnavailable} max unavailable, ${dep.strategy.maxSurge} max surge`) : '',
    templateText(dep.template),
    `Conditions:\n${indented(table([['Type         ', 'Status', 'Reason'], ['----', '------', '------'], ['Available', enough ? 'True' : 'False', enough ? 'MinimumReplicasAvailable' : 'MinimumReplicasUnavailable'], ['Progressing', stuck ? 'False' : 'True', done ? 'NewReplicaSetAvailable' : stuck ? 'ProgressDeadlineExceeded' : 'ReplicaSetUpdated']], { gap: 2 }), 2)}`,
    field('OldReplicaSets', old.length > 0 ? old.map(setText).join(', ') : '<none>', 17) + field('NewReplicaSet', current ? setText(current) : '<none>', 17),
    eventsText(c, `deployment/${dep.name}`, 17),
  ].join('')
}

function describeService(c: Cluster, service: Service): string {
  const top = (name: string, value: string | string[]) => field(name, value, 26)
  const named = service.portName ?? '<unset>'
  return [
    top('Name', service.name) + top('Namespace', 'default') + top('Labels', pairs(service.labels)) + top('Annotations', '<none>') + top('Selector', pairs(service.selector).join(',')) + top('Type', service.type),
    top('IP Family Policy', 'SingleStack') + top('IP Families', 'IPv4') + top('IP', service.clusterIp) + top('IPs', service.clusterIp),
    top('Port', `${named}  ${service.port}/TCP`) + top('TargetPort', `${service.targetName ?? service.targetPort}/TCP`),
    service.nodePort === null ? '' : top('NodePort', `${named}  ${service.nodePort}/TCP`),
    top('Endpoints', readyOf(c, service).map(({ pod, port }) => `${pod.ip}:${port}`).join(',')),
    top('Session Affinity', 'None') + (service.nodePort === null ? '' : top('External Traffic Policy', 'Cluster')) + top('Internal Traffic Policy', 'Cluster'),
    eventsText(c, `service/${service.name}`, 26),
  ].join('')
}

function describeNode(c: Cluster, node: KubeNode): string {
  const top = (name: string, value: string | string[]) => field(name, value, 20)
  const beat = when(node.ready ? c.now - (c.now % 10_000) : (node.lostAt ?? c.now))
  const since = when(node.since ?? node.created)
  const lost = ['Unknown', beat, since, 'NodeStatusUnknown', 'Kubelet stopped posting node status.']
  const condition = (type: string, reason: string, message: string, good = 'False') => (node.ready ? [type, good, beat, since, reason, message] : [type, ...lost])
  const taints = [...(node.cordoned ? ['node.kubernetes.io/unschedulable:NoSchedule'] : []), ...(node.ready ? [] : ['node.kubernetes.io/unreachable:NoExecute', 'node.kubernetes.io/unreachable:NoSchedule'])]
  const pods = c.pods.filter((pod) => pod.node === node.name)
  const share = (value: number | null, all: number, text: (value: number) => string) => (value ? `${text(value)} (${Math.floor((value * 100) / all)}%)` : '0 (0%)')
  const cpu = (value: number | null) => share(value, node.cpu, cpuText)
  const mem = (value: number | null) => share(value, node.mem, memText)
  const used = promised(c, node)
  const limit = pods.reduce((sum, { spec }) => ({ cpu: sum.cpu + (spec.limits.cpu ?? 0), mem: sum.mem + (spec.limits.mem ?? 0) }), { cpu: 0, mem: 0 })
  const size = `  cpu:                ${cpuText(node.cpu)}\n  memory:             ${memText(node.mem)}\n  pods:               110\n`
  const net = c.nodes.indexOf(node)
  return [
    top('Name', node.name) + top('Roles', node.control ? 'control-plane' : '<none>'),
    top('Labels', pairs({ 'kubernetes.io/arch': 'amd64', 'kubernetes.io/hostname': node.name, 'kubernetes.io/os': 'linux', ...(node.control && { 'node-role.kubernetes.io/control-plane': '' }) })),
    top('CreationTimestamp', when(node.created)) + top('Taints', taints.length > 0 ? taints : '<none>') + top('Unschedulable', String(node.cordoned)),
    `Conditions:\n${indented(table([['Type', 'Status', 'LastHeartbeatTime', 'LastTransitionTime', 'Reason', 'Message'], ['----', '------', '-----------------', '------------------', '------', '-------'], condition('MemoryPressure', 'KubeletHasSufficientMemory', 'kubelet has sufficient memory available'), condition('DiskPressure', 'KubeletHasNoDiskPressure', 'kubelet has no disk pressure'), condition('PIDPressure', 'KubeletHasSufficientPID', 'kubelet has sufficient PID available'), condition('Ready', 'KubeletReady', 'kubelet is posting ready status', 'True')], { gap: 3 }), 2)}`,
    `Addresses:\n  InternalIP:  ${node.ip}\n  Hostname:    ${node.name}\nCapacity:\n${size}Allocatable:\n${size}`,
    field('PodCIDR', `10.244.${net}.0/24`, 30) + field('PodCIDRs', `10.244.${net}.0/24`, 30) + field('Non-terminated Pods', `(${pods.length} in total)`, 30),
    indented(table([['Namespace', 'Name', 'CPU Requests', 'CPU Limits', 'Memory Requests', 'Memory Limits', 'Age'], ['---------', '----', '------------', '----------', '---------------', '-------------', '---'], ...pods.map(({ name, spec, created }) => ['default', name, cpu(spec.requests.cpu), cpu(spec.limits.cpu), mem(spec.requests.mem), mem(spec.limits.mem), age(c.now - created)])], { gap: 2 }), 2),
    `Allocated resources:\n  (Total limits may be over 100 percent, i.e., overcommitted.)\n${indented(table([['Resource', 'Requests', 'Limits'], ['--------', '--------', '------'], ['cpu', cpu(used.cpu), cpu(limit.cpu)], ['memory', mem(used.mem), mem(limit.mem)]], { gap: 2 }), 2)}`,
    eventsText(c, `node/${node.name}`, 20),
  ].join('')
}

function describeHpa(c: Cluster, hpa: Hpa): string {
  const top = (name: string, value: string) => field(name, value, 57)
  const now = c.deployments.find((dep) => dep.name === hpa.deployment)
  const cpu = now?.template.container.requests.cpu
  return [
    top('Name', hpa.name) + top('Namespace', 'default') + top('Labels', pairs(hpa.labels).join(',')) + top('Annotations', '<none>') + top('CreationTimestamp', when(hpa.created)) + top('Reference', `Deployment/${hpa.deployment}`),
    `${'Metrics:'.padEnd(57)}( current / target )\n${'  resource cpu on pods  (as a percentage of request):'.padEnd(57)}${hpa.measured == null ? '<unknown>' : `${hpa.measured}%${cpu ? ` (${Math.round((hpa.measured * cpu) / 100)}m)` : ''}`} / ${hpa.cpu}%\n`,
    top('Min replicas', String(hpa.min)) + top('Max replicas', String(hpa.max)) + top('Deployment pods', `${now?.replicas ?? 0} current / ${now?.replicas ?? 0} desired`),
    eventsText(c, `horizontalpodautoscaler/${hpa.name}`, 57),
  ].join('')
}

/** Что умеем рассказать; остальное честно отправляем в get -o yaml. */
const BUILD: Partial<Record<KindId, (c: Cluster, name: string) => string>> = {
  pods: (c, name) => describePod(c, c.pods.find((item) => item.name === name)!),
  deployments: (c, name) => describeDeployment(c, c.deployments.find((item) => item.name === name)!),
  services: (c, name) => describeService(c, c.services.find((item) => item.name === name)!),
  nodes: (c, name) => describeNode(c, c.nodes.find((item) => item.name === name)!),
  hpas: (c, name) => describeHpa(c, c.hpas.find((item) => item.name === name)!),
  configmaps: (c, name) => {
    const { labels, data } = c.configMaps.find((item) => item.name === name)!
    const top = (word: string, value: string | string[]) => field(word, value, 14)
    return `${top('Name', name)}${top('Namespace', 'default')}${top('Labels', pairs(labels))}${top('Annotations', '<none>')}\nData\n====\n${Object.entries(data).map(([key, value]) => `${key}:\n----\n${value}\n\n`).join('')}\nBinaryData\n====\n\n${field('Events', '<none>', 9)}`
  },
  secrets: (c, name) => {
    const { labels, data, type } = c.secrets.find((item) => item.name === name)!
    const top = (word: string, value: string | string[]) => field(word, value, 14)
    const width = Math.max(...Object.keys(data).map((key) => key.length), 0) + 3
    return `${top('Name', name)}${top('Namespace', 'default')}${top('Labels', pairs(labels))}${top('Annotations', '<none>')}\nType:  ${type ?? 'Opaque'}\n\nData\n====\n${Object.entries(data).map(([key, value]) => field(key, `${new TextEncoder().encode(value).length} bytes`, width)).join('')}`
  },
}

export function describe(call: Call): Result {
  const { c, opts, words } = call
  if (words.length === 0) return refuse(call, 'You must specify the type of resource to describe. Use "kubectl api-resources" for a complete list of supported resources.\n')
  const targets = targetsOf(words)
  if (typeof targets === 'string') return refuse(call, targets)
  const chosen = picker(opts.get('-l', '--selector'))
  const parts: string[] = []
  let err = ''
  for (const { info, name } of targets) {
    const build = BUILD[info.id]
    if (!build || info.id === 'events') return refuse(call, `тренажёр: describe здесь рассказывает о pod, node, deployment, service, configmap, secret и hpa. Для остальных есть kubectl get ${info.names[0]} -o yaml\n`)
    const all = sheetOf(c, info.id).rows.filter((row) => chosen(row.labels) && !['kubernetes', 'kube-root-ca.crt'].includes(row.name)).map((row) => row.name)
    // Точного имени нет - подойдут все, что с него начинаются.
    const names = name === null ? all : all.includes(name) ? [name] : all.filter((item) => item.startsWith(name))
    if (names.length === 0) err += name === null ? 'No resources found in default namespace.\n' : absent(info, name)
    parts.push(...names.map((item) => build(c, item)))
  }
  return reply(call, { out: parts.join('\n\n'), err, code: /^Error/m.test(err) ? 1 : 0 })
}
