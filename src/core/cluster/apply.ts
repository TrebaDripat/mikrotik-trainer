import { addPod } from './controllers'
import { setsOf, terminate } from './draft'
import { decode, KubeError, type Item } from './decode'
import type { KindId, KindInfo } from './kinds'
import { clusterIpOf, nodePortOf, same } from './names'
import type { Cluster } from './types'
import { goMap } from './units'
import { parseYaml, YamlError } from './yaml'

/** Просьбы попадают в кластер: apply, create, edit и delete. Все функции правят переданную копию. */

export type Outcome = 'created' | 'configured' | 'unchanged'
export const RESTARTED = 'kubectl.kubernetes.io/restartedAt'

const LISTS = { pods: 'pods', deployments: 'deployments', replicasets: 'replicaSets', services: 'services', ingresses: 'ingresses', configmaps: 'configMaps', secrets: 'secrets', hpas: 'hpas', nodes: 'nodes' } as const
export type StoredId = keyof typeof LISTS
export const isStored = (id: KindId): id is StoredId => id in LISTS
export const listOf = (c: Cluster, id: StoredId): { name: string }[] => c[LISTS[id]]
export const hasItem = (c: Cluster, { id }: KindInfo, name: string) => isStored(id) && listOf(c, id).some((item) => item.name === name)

/** Положить объект в список: новый, изменённый или такой же, как был. */
function put<T extends { name: string }>(list: T[], next: T): Outcome {
  const at = list.findIndex((item) => item.name === next.name)
  if (at < 0) {
    list.push(next)
    return 'created'
  }
  if (same(list[at], next)) return 'unchanged'
  list[at] = next
  return 'configured'
}

/** exact - текст показывает объект целиком (edit): чего в нём нет, то удалили нарочно. */
export function store(c: Cluster, { kind, value }: Item, exact = false): Outcome {
  const created = c.now
  if (kind === 'Deployment') {
    const old = c.deployments.find((item) => item.name === value.name)
    const appliedEnv = value.template.container.env.map((item) => item.name)
    if (!old) return put(c.deployments, { ...value, replicas: value.replicas ?? 1, revision: 0, history: [], created, progressAt: created, appliedEnv })
    if (!same(old.selector, value.selector)) throw new KubeError(`The Deployment "${value.name}" is invalid: spec.selector: Invalid value: v1.LabelSelector{MatchLabels:${goMap(value.selector)}, MatchExpressions:[]v1.LabelSelectorRequirement(nil)}: field is immutable`)
    const { container, annotations } = value.template
    // Что дописали командами set env и rollout restart, того в файле нет, и apply это не трогает.
    const kept = exact ? [] : old.template.container.env.filter(({ name }) => !appliedEnv.includes(name) && !old.appliedEnv?.includes(name))
    const restarted = exact ? undefined : old.template.annotations?.[RESTARTED]
    const notes = { ...annotations, ...(restarted && { [RESTARTED]: restarted }) }
    const template = { labels: value.template.labels, container: { ...container, env: [...container.env, ...kept] }, ...(Object.keys(notes).length > 0 && { annotations: notes }) }
    const { labels: _, deadline: __, ...rest } = old
    return put(c.deployments, { ...rest, ...value, template, replicas: value.replicas ?? old.replicas, appliedEnv: exact ? old.appliedEnv : appliedEnv })
  }
  if (kind === 'Service') {
    const old = c.services.find((item) => item.name === value.name)
    // Имя порта показываем числом: тем, что назвал Deployment.
    const named = value.targetName && c.deployments.map((dep) => dep.template.container).find((item) => item.portName === value.targetName)?.port
    return put(c.services, { ...value, targetPort: named || value.targetPort, clusterIp: old?.clusterIp ?? clusterIpOf(value.name), nodePort: value.type === 'ClusterIP' ? null : (value.nodePort ?? old?.nodePort ?? nodePortOf(value.name)), created: old?.created ?? created })
  }
  if (kind === 'Ingress') return put(c.ingresses, { ...value, created: c.ingresses.find((item) => item.name === value.name)?.created ?? created })
  if (kind === 'HorizontalPodAutoscaler') {
    const old = c.hpas.find((item) => item.name === value.name)
    return put(c.hpas, { ...value, created: old?.created ?? created, ...(old?.measured !== undefined && { measured: old.measured }), ...(old?.wanted && { wanted: old.wanted }) })
  }
  if (kind === 'Pod') {
    const old = c.pods.find((item) => item.name === value.name)
    if (!old) {
      addPod(c, { ...value, owner: null })
      return 'created'
    }
    if (!same(old.spec, value.spec)) throw new KubeError(`The Pod "${value.name}" is invalid: spec: Forbidden: pod updates may not change fields other than \`spec.containers[*].image\`,\`spec.initContainers[*].image\`,\`spec.activeDeadlineSeconds\`,\`spec.tolerations\` (only additions to existing tolerations),\`spec.terminationGracePeriodSeconds\` (allow it to be set to 1 if it was previously negative)`)
    if (same(old.labels, value.labels)) return 'unchanged'
    old.labels = value.labels
    return 'configured'
  }
  const list = kind === 'ConfigMap' ? c.configMaps : c.secrets
  return put(list, { ...value, created: list.find((item) => item.name === value.name)?.created ?? created })
}

export interface Report {
  out: string
  err: string
  /** То же самое по порядку: после первого объекта могла быть ошибка, а после неё ещё один удачный. */
  said: ['out' | 'err', string][]
  /** Сколько объектов на самом деле поменялось. */
  changed: number
  /** Хотя бы один объект не приняли. */
  failed: boolean
}

/** Применить все документы одного файла. Ошибка в одном не мешает остальным. */
export function applyText(c: Cluster, source: string, file: string, verb: 'apply' | 'create' | 'edit' = 'apply'): Report {
  const report: Report = { out: '', err: '', said: [], changed: 0, failed: false }
  const add = (stream: 'out' | 'err', text: string) => {
    report[stream] += text
    report.said.push([stream, text])
  }
  let docs
  try {
    docs = parseYaml(source)
  } catch (error) {
    if (!(error instanceof YamlError)) throw error
    add('err', `error: error parsing ${file}: error converting YAML to JSON: ${error.message}\n`)
    return { ...report, failed: true }
  }
  if (docs.length === 0) {
    add('err', `error: no objects passed to ${verb}\n`)
    return { ...report, failed: true }
  }
  for (const doc of docs) {
    try {
      const { info, item, skipped } = decode(doc, file, (known, name) => hasItem(c, known, name))
      if (verb === 'create' && hasItem(c, info, item.value.name)) throw new KubeError(`Error from server (AlreadyExists): error when creating "${file}": ${info.many} "${item.value.name}" already exists`)
      const outcome = store(c, item, verb === 'edit')
      if (outcome !== 'unchanged') report.changed++
      add('out', `${info.one}/${item.value.name} ${verb === 'edit' ? 'edited' : outcome}\n`)
      if (skipped.length > 0) add('err', `тренажёр: ${skipped.join(', ')}: поле настоящее, но в учебном кластере ни на что не влияет\n`)
    } catch (error) {
      if (!(error instanceof KubeError)) throw error
      report.failed = true
      add('err', `${error.message}\n`)
    }
  }
  return report
}

/** Виды и имена объектов из файла: по ним работает delete -f. */
export function namesIn(source: string, file: string): { info: KindInfo; name: string }[] {
  return parseYaml(source).map((doc) => {
    const { info, item } = decode(doc, file, () => true)
    return { info, name: item.value.name }
  })
}

/** Убрать объект. Вместе с хозяином уходит всё, что он создал. false - такого не было. */
export function remove(c: Cluster, id: StoredId, name: string): boolean {
  if (!listOf(c, id).some((item) => item.name === name)) return false
  const dropSet = (set: string) => {
    c.replicaSets = c.replicaSets.filter((item) => item.name !== set)
    for (const pod of c.pods.filter((item) => item.owner === set)) terminate(c, pod)
  }
  if (id === 'pods') terminate(c, c.pods.find((pod) => pod.name === name)!)
  else if (id === 'replicasets') dropSet(name)
  else {
    if (id === 'deployments') for (const set of setsOf(c, c.deployments.find((dep) => dep.name === name)!)) dropSet(set.name)
    const key = LISTS[id]
    Object.assign(c, { [key]: listOf(c, id).filter((item) => item.name !== name) })
  }
  return true
}
