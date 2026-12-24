import { cpuOf, fromBase64, goMap, memOf } from './units'
import { ABROAD, KINDS, type KindInfo } from './kinds'
import { inspect, SHAPES, type Found } from './shapes'
import type { Config, ContainerSpec, Deployment, EnvVar, Hpa, Ingress, Probe, Service } from './types'
import type { Yaml } from './yaml'

/** Манифест превращается в объект кластера. Здесь же проверки, которые делает сервер, и ошибки его словами. */

/** Ошибка целиком, как её напечатает kubectl. */
export class KubeError extends Error {}

export type Item =
  | { kind: 'Deployment'; value: Omit<Deployment, 'replicas' | 'revision' | 'history' | 'created' | 'progressAt'> & { replicas: number | null } }
  | { kind: 'Pod'; value: { name: string; labels: Record<string, string>; spec: ContainerSpec } }
  | { kind: 'Service'; value: Omit<Service, 'clusterIp' | 'created'> }
  | { kind: 'Ingress'; value: Omit<Ingress, 'created'> }
  | { kind: 'ConfigMap' | 'Secret'; value: Omit<Config, 'created'> }
  | { kind: 'HorizontalPodAutoscaler'; value: Omit<Hpa, 'created'> }

export interface Decoded {
  info: KindInfo
  item: Item
  /** Поля, которые приняты, но здесь ни на что не влияют. */
  skipped: string[]
}

type Raw = { [key: string]: Yaml }
const map = (value: Yaml | undefined): Raw => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
const list = (value: Yaml | undefined): Raw[] => (Array.isArray(value) ? value.map(map) : [])
const text = (value: Yaml | undefined) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '')
const count = (value: Yaml | undefined, other: number) => (typeof value === 'number' ? value : other)
const words = (value: Yaml | undefined): Record<string, string> => Object.fromEntries(Object.entries(map(value)).map(([key, item]) => [key, item === null ? '' : String(item)]))
const labelled = (labels: Record<string, string>) => (Object.keys(labels).length > 0 ? { labels } : {})

const SUBDOMAIN = "a lowercase RFC 1123 subdomain must consist of lower case alphanumeric characters, '-' or '.', and must start and end with an alphanumeric character (e.g. 'example.com', regex used for validation is '[a-z0-9]([-a-z0-9]*[a-z0-9])?(\\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*')"

/** Собирает нарушения одного объекта: сервер называет их все сразу. */
class Rules {
  readonly broken: string[] = []
  add(path: string, why: string) {
    this.broken.push(`${path}: ${why}`)
  }
  required(path: string, value: string | number) {
    if (value === '' || Number.isNaN(value)) this.add(path, 'Required value')
  }
}

function probe(raw: Yaml | undefined, ports: Raw[]): Probe | null {
  if (!raw) return null
  const value = map(raw)
  const { path, port } = map(value.httpGet)
  const number = typeof port === 'number' ? port : count(ports.find((item) => item.name === port)?.containerPort, 0)
  return { path: text(path) || '/', port: number, delay: count(value.initialDelaySeconds, 0), period: Math.max(1, count(value.periodSeconds, 10)), failures: Math.max(1, count(value.failureThreshold, 3)) }
}

function container(raw: Raw, at: string, rules: Rules): ContainerSpec {
  const ports = list(raw.ports)
  rules.required(`${at}.name`, text(raw.name))
  rules.required(`${at}.image`, text(raw.image))
  const { requests, limits } = { requests: map(map(raw.resources).requests), limits: map(map(raw.resources).limits) }
  const limit = { cpu: cpuOf(limits.cpu), mem: memOf(limits.memory) }
  // Указан только предел: бронь станет такой же.
  const request = { cpu: cpuOf(requests.cpu) ?? limit.cpu, mem: memOf(requests.memory) ?? limit.mem }
  if (limit.cpu !== null && request.cpu !== null && request.cpu > limit.cpu) rules.add(`${at}.resources.requests`, `Invalid value: "${text(requests.cpu)}": must be less than or equal to cpu limit of ${text(limits.cpu)}`)
  if (limit.mem !== null && request.mem !== null && request.mem > limit.mem) rules.add(`${at}.resources.requests`, `Invalid value: "${text(requests.memory)}": must be less than or equal to memory limit of ${text(limits.memory)}`)
  const env = list(raw.env).map((item): EnvVar => {
    const { configMapKeyRef, secretKeyRef } = map(item.valueFrom)
    const ref = map(configMapKeyRef ?? secretKeyRef)
    return configMapKeyRef || secretKeyRef ? { name: text(item.name), from: { kind: configMapKeyRef ? 'ConfigMap' : 'Secret', name: text(ref.name), key: text(ref.key) } } : { name: text(item.name), value: text(item.value) }
  })
  const command = [...(Array.isArray(raw.command) ? raw.command : []), ...(Array.isArray(raw.args) ? raw.args : [])].map(text)
  const startup = probe(raw.startupProbe, ports)
  const portName = text(ports[0]?.name)
  return {
    name: text(raw.name),
    image: text(raw.image),
    port: ports[0] ? count(ports[0].containerPort, 0) : null,
    env,
    envFrom: list(raw.envFrom).map((item) => ({ kind: item.configMapRef ? 'ConfigMap' : 'Secret', name: text(map(item.configMapRef ?? item.secretRef).name) })),
    requests: request,
    limits: limit,
    readiness: probe(raw.readinessProbe, ports),
    liveness: probe(raw.livenessProbe, ports),
    ...(startup && { startup }),
    ...(portName && { portName }),
    ...(command.length > 0 && { command }),
  }
}

/** Содержимое пода. Второго контейнера в учебном поде нет. */
function podSpec(raw: Yaml | undefined, at: string, rules: Rules): ContainerSpec {
  const all = list(map(raw).containers)
  if (all.length === 0) rules.add(`${at}.containers`, 'Required value')
  if (all.length > 1) throw new KubeError('тренажёр: в учебном поде бывает только один контейнер')
  return container(all[0] ?? { name: 'none', image: 'none' }, `${at}.containers[0]`, rules)
}

const BUILD: Record<Item['kind'], (raw: Raw, name: string, labels: Record<string, string>, rules: Rules) => Item['value']> = {
  Pod: (raw, name, labels, rules) => ({ name, labels, spec: podSpec(raw.spec, 'spec', rules) }),

  Deployment: (raw, name, labels, rules) => {
    const spec = map(raw.spec)
    const template = map(spec.template)
    const selector = words(map(spec.selector).matchLabels)
    const own = words(map(template.metadata).labels)
    if (Object.keys(selector).length === 0) rules.add('spec.selector', 'Required value')
    if (!Object.entries(selector).every(([key, value]) => own[key] === value) || Object.keys(selector).length === 0) rules.add('spec.template.metadata.labels', `Invalid value: ${goMap(own)}: \`selector\` does not match template \`labels\``)
    const policy = text(map(template.spec).restartPolicy)
    if (policy && policy !== 'Always') rules.add('spec.template.spec.restartPolicy', `Unsupported value: "${policy}": supported values: "Always"`)
    const strategy = map(spec.strategy)
    const type = text(strategy.type) || 'RollingUpdate'
    if (type !== 'RollingUpdate' && type !== 'Recreate') rules.add('spec.strategy.type', `Unsupported value: "${type}": supported values: "Recreate", "RollingUpdate"`)
    const { maxSurge = '25%', maxUnavailable = '25%' } = map(strategy.rollingUpdate)
    if (/^0%?$/.test(text(maxSurge)) && /^0%?$/.test(text(maxUnavailable))) rules.add('spec.strategy.rollingUpdate.maxUnavailable', 'Invalid value: 0: may not be 0 when `maxSurge` is 0')
    const replicas = typeof spec.replicas === 'number' ? spec.replicas : null
    if (replicas !== null && replicas < 0) rules.add('spec.replicas', `Invalid value: ${replicas}: must be greater than or equal to 0`)
    const annotations = words(map(template.metadata).annotations)
    return {
      name,
      ...labelled(labels),
      replicas,
      selector,
      template: { labels: own, container: podSpec(template.spec, 'spec.template.spec', rules), ...(Object.keys(annotations).length > 0 && { annotations }) },
      strategy: { type: type === 'Recreate' ? 'Recreate' : 'RollingUpdate', maxSurge: text(maxSurge), maxUnavailable: text(maxUnavailable) },
      ...(typeof spec.progressDeadlineSeconds === 'number' && spec.progressDeadlineSeconds !== 600 && { deadline: spec.progressDeadlineSeconds }),
    }
  },

  Service: (raw, name, labels, rules) => {
    const spec = map(raw.spec)
    const ports = list(spec.ports)
    const type = text(spec.type) || 'ClusterIP'
    if (type !== 'ClusterIP' && type !== 'NodePort' && type !== 'LoadBalancer') rules.add('spec.type', `Unsupported value: "${type}": supported values: "ClusterIP", "ExternalName", "LoadBalancer", "NodePort"`)
    if (ports.length === 0) rules.add('spec.ports', 'Required value')
    if (ports.length > 1) throw new KubeError('тренажёр: у учебного Service бывает только один порт')
    const [port = {}] = ports
    const number = count(port.port, NaN)
    if (ports.length > 0) rules.required('spec.ports[0].port', number)
    if (number < 1 || number > 65535) rules.add('spec.ports[0].port', `Invalid value: ${number}: must be between 1 and 65535, inclusive`)
    const nodePort = typeof port.nodePort === 'number' ? port.nodePort : null
    if (nodePort !== null && (nodePort < 30000 || nodePort > 32767)) rules.add('spec.ports[0].nodePort', `Invalid value: ${nodePort}: provided port is not in the valid range. The range of valid ports is 30000-32767`)
    const target = port.targetPort
    const named = typeof target === 'string' && /[a-z]/i.test(target)
    return { name, ...labelled(labels), type: type as Service['type'], selector: words(spec.selector), port: number, targetPort: named ? number : count(typeof target === 'string' ? Number(target) : target, number), nodePort, ...(named && { targetName: target }), ...(text(port.name) && { portName: text(port.name) }) }
  },

  Ingress: (raw, name, labels, rules) => {
    const spec = map(raw.spec)
    const all = list(spec.rules)
    if (all.length > 1) throw new KubeError('тренажёр: у учебного Ingress бывает только один host')
    const paths = list(map(all[0]?.http).paths)
    if (paths.length === 0) rules.add('spec', 'Invalid value: "": either `defaultBackend` or `rules` must be specified')
    const secret = text(list(spec.tls)[0]?.secretName)
    return {
      name,
      ...labelled(labels),
      className: text(spec.ingressClassName),
      host: text(all[0]?.host),
      rules: paths.map((item, index) => {
        if (!text(item.pathType)) rules.add(`spec.rules[0].http.paths[${index}].pathType`, 'Required value: pathType must be specified')
        const service = map(map(item.backend).service)
        return { path: text(item.path) || '/', service: text(service.name), port: count(map(service.port).number, 0) }
      }),
      ...(secret && { tls: secret }),
    }
  },

  ConfigMap: (raw, name, labels) => ({ name, ...labelled(labels), data: words(raw.data) }),

  Secret: (raw, name, labels) => {
    const data = Object.fromEntries(Object.entries(words(raw.data)).map(([key, value]) => [key, fromBase64(value)]))
    return { name, ...labelled(labels), data: { ...data, ...words(raw.stringData) }, type: text(raw.type) || 'Opaque' }
  },

  HorizontalPodAutoscaler: (raw, name, labels, rules) => {
    const spec = map(raw.spec)
    const min = count(spec.minReplicas, 1)
    const max = count(spec.maxReplicas, NaN)
    rules.required('spec.maxReplicas', max)
    if (max < min) rules.add('spec.maxReplicas', `Invalid value: ${max}: must be greater than or equal to \`minReplicas\``)
    const cpu = list(spec.metrics).map((item) => map(item.resource)).find((item) => item.name === 'cpu')
    if (list(spec.metrics).length > 0 && !cpu) throw new KubeError('тренажёр: учебный HPA следит только за процессором: resource.name: cpu')
    return { name, ...labelled(labels), deployment: text(map(spec.scaleTargetRef).name), min, max, cpu: count(map(cpu?.target).averageUtilization, 80) }
  },
}

/** Один документ манифеста. exists - есть ли такой объект в кластере: от этого зависит начало ошибки. */
export function decode(doc: Yaml, file: string, exists: (info: KindInfo, name: string) => boolean): Decoded {
  const raw = map(doc)
  const [kind, apiVersion, name] = [text(raw.kind), text(raw.apiVersion), text(map(raw.metadata).name)]
  const unset = [...(apiVersion ? [] : ['apiVersion not set']), ...(kind ? [] : ['kind not set'])]
  if (unset.length > 0) throw new KubeError(`error: error validating "${file}": error validating data: ${unset.length > 1 ? `[${unset.join(', ')}]` : unset[0]}; if you choose to ignore these errors, turn validation off with --validate=false`)
  const info = KINDS.find((item) => item.kind === kind)
  const shape = SHAPES[kind]
  if (!shape && (info || ABROAD.test(kind))) throw new KubeError(`тренажёр: ${kind} в учебный кластер не положить, этот кусок файла пропущен`)
  if (kind === 'HorizontalPodAutoscaler' && apiVersion !== info?.apiVersion && /^autoscaling\/v/.test(apiVersion)) throw new KubeError('тренажёр: HPA здесь понимает только apiVersion: autoscaling/v2')
  if (!info || !shape || info.apiVersion !== apiVersion) throw new KubeError(`error: resource mapping not found for name: "${name}" namespace: "" from "${file}": no matches for kind "${kind}" in version "${apiVersion}"\nensure CRDs are installed first`)
  const namespace = text(map(raw.metadata).namespace)
  if (namespace && namespace !== 'default') throw new KubeError(`тренажёр: здесь есть только пространство имён default, а в файле ${namespace}`)

  const found: Found = { unknown: [], skipped: [] }
  const bad = (detail: string) => new KubeError(`Error from server (BadRequest): error when ${exists(info, name) ? 'patching' : 'creating'} "${file}": ${kind} in version "${apiVersion.split('/').at(-1)}" cannot be handled as a ${kind}: ${detail}`)
  const rules = new Rules()
  let value: Item['value']
  try {
    inspect(raw, shape, '', kind, found)
    if (found.unknown.length > 0) throw new Error(`strict decoding error: ${found.unknown.map((path) => `unknown field "${path}"`).join(', ')}`)
    if (!name) throw new KubeError(`error: error when retrieving current configuration of:\nResource: "${apiVersion}, Resource=${info.names[0]}", GroupVersionKind: "${apiVersion}, Kind=${kind}"\nName: "", Namespace: "default"\nfrom server for: "${file}": resource name may not be empty`)
    if (!/^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/.test(name)) rules.add('metadata.name', `Invalid value: "${name}": ${SUBDOMAIN}`)
    value = BUILD[kind as Item['kind']](raw, name, words(map(raw.metadata).labels), rules)
  } catch (error) {
    if (error instanceof KubeError) throw error
    throw bad(error instanceof Error ? error.message : String(error))
  }
  if (rules.broken.length > 0) throw new KubeError(`The ${kind} "${name}" is invalid: ${rules.broken.length > 1 ? `\n${rules.broken.map((line) => `* ${line}`).join('\n')}` : rules.broken[0]}`)
  return { info, item: { kind, value } as Item, skipped: found.skipped }
}
