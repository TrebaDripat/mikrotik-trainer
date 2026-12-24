import { SHOP } from '@/core/shell/shop'
import { rolloutOf } from '../controllers'
import { nodeOf, podsOf } from '../draft'
import type { KindId } from '../kinds'
import { fnv, suffix } from '../names'
import type { Cluster, ContainerSpec, KubeNode, Pod, Service } from '../types'
import { endpointsOf } from '../visit'
import { age, labelText } from './call'

/** Таблицы kubectl get: какие колонки у какого вида и что в них стоит. */

export interface Row {
  name: string
  created: number
  labels?: Record<string, string>
  /** Всё между NAME и AGE. */
  cells: string[]
  wide?: string[]
}
export interface Sheet {
  head: string[]
  wide?: string[]
  rows: Row[]
}

/** Слово в колонке STATUS. */
export function podStatus(pod: Pod): string {
  if (pod.deletedAt !== null) return 'Terminating'
  if (pod.waiting) return pod.waiting
  if (pod.running) return 'Running'
  return pod.node === null || !pod.last ? 'Pending' : pod.last.reason
}
/** Пока узел молчит или контейнер ещё заканчивает дела, в READY стоит прежнее. */
export function podReady(c: Cluster, pod: Pod): boolean {
  const node = nodeOf(c, pod)
  const past = pod.deletedAt !== null || (node !== undefined && !node.ready)
  return pod.running && (past ? (pod.wasReady ?? pod.ready) : pod.ready)
}
export const restartsText = (c: Cluster, pod: Pod) => (pod.restarts > 0 && pod.last ? `${pod.restarts} (${age(c.now - pod.last.at)} ago)` : String(pod.restarts))
export const nodeStatus = (node: KubeNode) => `${node.ready ? 'Ready' : 'NotReady'}${node.cordoned ? ',SchedulingDisabled' : ''}`
export const sliceName = (service: string) => `${service}-${suffix(fnv(service))}`

const containers = (spec: ContainerSpec, selector: Record<string, string>) => [spec.name, spec.image, labelText(selector)]
const ports = ({ port, nodePort }: Service) => `${port}${nodePort === null ? '' : `:${nodePort}`}/TCP`
/** Больше трёх адресов kubectl не показывает. */
const some = (list: string[]) => (list.length > 3 ? `${list.slice(0, 3).join(',')} + ${list.length - 3} more...` : list.join(','))
/** Вход получает адрес через пару секунд после создания: его записывает контроллер. */
export const ingressAddress = (c: Cluster, created: number) => (c.now - created >= 2_000 ? SHOP.publicIp : '')

const BUILD: Record<Exclude<KindId, 'events'>, (c: Cluster, born: number) => Sheet> = {
  pods: (c) => ({
    head: ['READY', 'STATUS', 'RESTARTS'],
    wide: ['IP', 'NODE', 'NOMINATED NODE', 'READINESS GATES'],
    rows: c.pods.map((pod) => ({ name: pod.name, created: pod.created, labels: pod.labels, cells: [podReady(c, pod) ? '1/1' : '0/1', podStatus(pod), restartsText(c, pod)], wide: [pod.ip ?? '<none>', pod.node ?? '<none>', '<none>', '<none>'] })),
  }),
  deployments: (c) => ({
    head: ['READY', 'UP-TO-DATE', 'AVAILABLE'],
    wide: ['CONTAINERS', 'IMAGES', 'SELECTOR'],
    rows: c.deployments.map((dep) => {
      const { updated, ready } = rolloutOf(c, dep)
      return { name: dep.name, created: dep.created, labels: dep.labels, cells: [`${ready}/${dep.replicas}`, String(updated), String(ready)], wide: containers(dep.template.container, dep.selector) }
    }),
  }),
  replicasets: (c) => ({
    head: ['DESIRED', 'CURRENT', 'READY'],
    wide: ['CONTAINERS', 'IMAGES', 'SELECTOR'],
    rows: c.replicaSets.map((set) => {
      const pods = podsOf(c, set)
      const labels = { ...set.template.labels, 'pod-template-hash': set.hash }
      return { name: set.name, created: set.created, labels, cells: [String(set.replicas), String(pods.length), String(pods.filter((pod) => pod.ready).length)], wide: containers(set.template.container, labels) }
    }),
  }),
  services: (c, born) => ({
    head: ['TYPE', 'CLUSTER-IP', 'EXTERNAL-IP', 'PORT(S)'],
    wide: ['SELECTOR'],
    rows: [
      { name: 'kubernetes', created: born, labels: { component: 'apiserver', provider: 'kubernetes' }, cells: ['ClusterIP', '10.96.0.1', '<none>', '443/TCP'], wide: ['<none>'] },
      ...c.services.map((service) => ({ name: service.name, created: service.created, labels: service.labels, cells: [service.type, service.clusterIp, service.type === 'LoadBalancer' ? '<pending>' : '<none>', ports(service)], wide: [labelText(service.selector)] })),
    ],
  }),
  endpointslices: (c, born) => ({
    head: ['ADDRESSTYPE', 'PORTS', 'ENDPOINTS'],
    rows: [
      { name: 'kubernetes', created: born, cells: ['IPv4', '6443', '10.0.0.11'] },
      ...c.services.map((service) => {
        const found = endpointsOf(c, service)
        return { name: sliceName(service.name), created: service.created, labels: { 'kubernetes.io/service-name': service.name }, cells: ['IPv4', found.length > 0 ? String(found[0]!.port) : '<unset>', found.length > 0 ? some(found.map(({ pod }) => pod.ip!)) : '<unset>'] }
      }),
    ],
  }),
  endpoints: (c, born) => ({
    head: ['ENDPOINTS'],
    rows: [
      { name: 'kubernetes', created: born, cells: ['10.0.0.11:6443'] },
      ...c.services.map((service) => ({ name: service.name, created: service.created, cells: [some(endpointsOf(c, service).filter(({ pod }) => pod.ready).map(({ pod, port }) => `${pod.ip}:${port}`)) || '<none>'] })),
    ],
  }),
  ingresses: (c) => ({
    head: ['CLASS', 'HOSTS', 'ADDRESS', 'PORTS'],
    rows: c.ingresses.map((item) => ({ name: item.name, created: item.created, labels: item.labels, cells: [item.className || '<none>', item.host || '*', ingressAddress(c, item.created), item.tls ? '80, 443' : '80'] })),
  }),
  configmaps: (c, born) => ({ head: ['DATA'], rows: [{ name: 'kube-root-ca.crt', created: born, cells: ['1'] }, ...c.configMaps.map((item) => ({ name: item.name, created: item.created, labels: item.labels, cells: [String(Object.keys(item.data).length)] }))] }),
  secrets: (c) => ({ head: ['TYPE', 'DATA'], rows: c.secrets.map((item) => ({ name: item.name, created: item.created, labels: item.labels, cells: [item.type ?? 'Opaque', String(Object.keys(item.data).length)] })) }),
  hpas: (c) => ({
    head: ['REFERENCE', 'TARGETS', 'MINPODS', 'MAXPODS', 'REPLICAS'],
    rows: c.hpas.map((hpa) => ({ name: hpa.name, created: hpa.created, labels: hpa.labels, cells: [`Deployment/${hpa.deployment}`, `cpu: ${hpa.measured == null ? '<unknown>' : `${hpa.measured}%`}/${hpa.cpu}%`, String(hpa.min), String(hpa.max), String(hpa.measured === undefined ? 0 : (c.deployments.find((dep) => dep.name === hpa.deployment)?.replicas ?? 0))] })),
  }),
  nodes: (c) => ({
    head: ['STATUS', 'ROLES'],
    wide: ['INTERNAL-IP', 'EXTERNAL-IP', 'OS-IMAGE', 'KERNEL-VERSION', 'CONTAINER-RUNTIME'],
    rows: c.nodes.map((node) => ({ name: node.name, created: node.created, labels: { 'kubernetes.io/arch': 'amd64', 'kubernetes.io/hostname': node.name, 'kubernetes.io/os': 'linux', ...(node.control && { 'node-role.kubernetes.io/control-plane': '' }) }, cells: [nodeStatus(node), node.control ? 'control-plane' : '<none>'], wide: [node.ip, '<none>', 'Ubuntu 24.04.4 LTS', '6.8.0-90-generic', 'containerd://2.2.1'] })),
  }),
  namespaces: (_, born) => ({ head: ['STATUS'], rows: ['default', 'kube-flannel', 'kube-node-lease', 'kube-public', 'kube-system', 'traefik'].map((name) => ({ name, created: born, labels: { 'kubernetes.io/metadata.name': name }, cells: ['Active'] })) }),
}

export function sheetOf(c: Cluster, id: Exclude<KindId, 'events'>): Sheet {
  const sheet = BUILD[id](c, c.nodes[0]?.created ?? c.now)
  return { ...sheet, rows: sheet.rows.sort((a, b) => (a.name < b.name ? -1 : 1)) }
}
/** Шапка и строки текстом. У узлов после AGE стоит ещё версия. */
export function cellsOf(c: Cluster, id: KindId, sheet: Sheet, { wide = false, labels = false, prefix = '' } = {}): string[][] {
  const tail = id === 'nodes'
  return [
    ['NAME', ...sheet.head, 'AGE', ...(tail ? ['VERSION'] : []), ...(wide ? (sheet.wide ?? []) : []), ...(labels ? ['LABELS'] : [])],
    ...sheet.rows.map((row) => [`${prefix}${row.name}`, ...row.cells, age(c.now - row.created), ...(tail ? ['v1.38.0'] : []), ...(wide ? (row.wide ?? []) : []), ...(labels ? [labelText(row.labels)] : [])]),
  ]
}
