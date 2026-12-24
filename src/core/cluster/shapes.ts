import type { Yaml } from './yaml'

/**
 * Какие поля бывают в манифестах. Настоящий сервер не пропускает незнакомое поле: так ловится опечатка.
 * quiet - поле служебное, молчим. skip - поле настоящее, но учебный кластер с ним ничего не делает и скажет об этом.
 */
export type Shape = 'string' | 'int' | 'bool' | 'quantity' | 'intOrString' | 'strings' | 'quiet' | 'skip' | [Shape] | { [field: string]: Shape }

const each = (shape: Shape, ...fields: string[]) => Object.fromEntries(fields.map((field) => [field, shape]))

const META: Shape = { name: 'string', labels: 'strings', ...each('quiet', 'namespace', 'annotations', 'creationTimestamp', 'uid', 'resourceVersion', 'generation', 'managedFields', 'ownerReferences'), ...each('skip', 'finalizers', 'generateName') }
const KEY_REF: Shape = { name: 'string', key: 'string', optional: 'skip' }
const PROBE: Shape = {
  httpGet: { path: 'string', port: 'intOrString', scheme: 'quiet', host: 'skip', httpHeaders: 'skip' },
  ...each('int', 'initialDelaySeconds', 'periodSeconds', 'failureThreshold'),
  ...each('quiet', 'timeoutSeconds', 'successThreshold'),
  ...each('skip', 'tcpSocket', 'exec', 'grpc', 'terminationGracePeriodSeconds'),
}
const AMOUNT: Shape = { cpu: 'quantity', memory: 'quantity', 'ephemeral-storage': 'skip' }
const CONTAINER: Shape = {
  name: 'string',
  image: 'string',
  command: ['string'],
  args: ['string'],
  ports: [{ name: 'string', containerPort: 'int', protocol: 'quiet', hostPort: 'skip', hostIP: 'skip' }],
  env: [{ name: 'string', value: 'string', valueFrom: { configMapKeyRef: KEY_REF, secretKeyRef: KEY_REF, fieldRef: 'skip', resourceFieldRef: 'skip' } }],
  envFrom: [{ configMapRef: { name: 'string', optional: 'skip' }, secretRef: { name: 'string', optional: 'skip' }, prefix: 'skip' }],
  resources: { requests: AMOUNT, limits: AMOUNT, claims: 'skip' },
  readinessProbe: PROBE,
  livenessProbe: PROBE,
  startupProbe: PROBE,
  ...each('quiet', 'imagePullPolicy', 'terminationMessagePath', 'terminationMessagePolicy', 'stdin', 'tty'),
  ...each('skip', 'lifecycle', 'securityContext', 'volumeMounts', 'volumeDevices', 'workingDir', 'restartPolicy', 'resizePolicy'),
}
const POD_SPEC: Shape = {
  containers: [CONTAINER],
  restartPolicy: 'string',
  ...each('quiet', 'terminationGracePeriodSeconds', 'dnsPolicy', 'schedulerName', 'enableServiceLinks'),
  ...each('skip', 'securityContext', 'nodeSelector', 'nodeName', 'affinity', 'tolerations', 'topologySpreadConstraints', 'serviceAccountName', 'serviceAccount', 'automountServiceAccountToken', 'imagePullSecrets', 'initContainers', 'volumes', 'priorityClassName', 'hostNetwork', 'hostAliases', 'runtimeClassName', 'dnsConfig', 'hostname', 'subdomain'),
}

export const SHAPES: Record<string, { [field: string]: Shape }> = {
  Pod: { spec: POD_SPEC, status: 'quiet' },
  Deployment: {
    spec: {
      replicas: 'int',
      selector: { matchLabels: 'strings', matchExpressions: 'skip' },
      strategy: { type: 'string', rollingUpdate: { maxSurge: 'intOrString', maxUnavailable: 'intOrString' } },
      template: { metadata: META, spec: POD_SPEC },
      progressDeadlineSeconds: 'int',
      ...each('quiet', 'revisionHistoryLimit'),
      ...each('skip', 'minReadySeconds', 'paused'),
    },
    status: 'quiet',
  },
  Service: {
    spec: {
      type: 'string',
      selector: 'strings',
      ports: [{ name: 'string', port: 'int', targetPort: 'intOrString', nodePort: 'int', protocol: 'quiet', appProtocol: 'skip' }],
      ...each('quiet', 'clusterIP', 'clusterIPs', 'ipFamilies', 'ipFamilyPolicy', 'internalTrafficPolicy', 'sessionAffinity'),
      ...each('skip', 'externalTrafficPolicy', 'externalIPs', 'externalName', 'loadBalancerIP', 'loadBalancerClass', 'publishNotReadyAddresses', 'sessionAffinityConfig'),
    },
    status: 'quiet',
  },
  Ingress: {
    spec: {
      ingressClassName: 'string',
      tls: [{ hosts: ['string'], secretName: 'string' }],
      rules: [{ host: 'string', http: { paths: [{ path: 'string', pathType: 'string', backend: { service: { name: 'string', port: { number: 'int', name: 'string' } }, resource: 'skip' } }] } }],
      defaultBackend: 'skip',
    },
    status: 'quiet',
  },
  ConfigMap: { data: 'strings', binaryData: 'skip', immutable: 'skip' },
  Secret: { data: 'strings', stringData: 'strings', type: 'string', immutable: 'skip' },
  HorizontalPodAutoscaler: {
    spec: {
      scaleTargetRef: { apiVersion: 'string', kind: 'string', name: 'string' },
      minReplicas: 'int',
      maxReplicas: 'int',
      metrics: [{ type: 'string', resource: { name: 'string', target: { type: 'string', averageUtilization: 'int', averageValue: 'skip', value: 'skip' } }, ...each('skip', 'pods', 'object', 'external', 'containerResource') }],
      behavior: 'skip',
    },
    status: 'quiet',
  },
}
for (const shape of Object.values(SHAPES)) Object.assign(shape, { apiVersion: 'string', kind: 'string', metadata: META })

export interface Found {
  unknown: string[]
  skipped: string[]
}

const isEmpty = (value: Yaml) => value === null || (typeof value === 'object' && Object.keys(value).length === 0)
const jsonType = (value: Yaml) => (Array.isArray(value) ? 'array' : typeof value === 'boolean' ? 'bool' : typeof value)
const GO: Record<string, string> = { string: 'string', int: 'int32', bool: 'bool', strings: 'map[string]string', quantity: 'resource.Quantity', intOrString: 'intstr.IntOrString' }

/** Значение не того вида: сервер называет структуру Go и дорогу до поля без номеров. */
function wrongType(value: Yaml, path: string, type: string, kind: string): Error {
  const clean = path.replace(/\[\d+\]/g, '')
  const owner = /\.env\.\w+$/.test(clean) ? 'EnvVar' : /\.ports\.\w+$/.test(clean) ? (kind === 'Service' ? 'ServicePort' : 'ContainerPort') : /containers\.\w+$/.test(clean) ? 'Container' : /metadata\.\w+$/.test(clean) ? 'ObjectMeta' : /^spec\.\w+$/.test(clean) ? `${kind}Spec` : kind
  return new Error(`json: cannot unmarshal ${jsonType(value)} into Go struct field ${owner}.${clean} of type ${type}`)
}

/** Сверить значение с образцом: собрать незнакомые и пропущенные поля, на неверном виде остановиться. */
export function inspect(value: Yaml, shape: Shape, path: string, kind: string, found: Found) {
  if (value === null || shape === 'quiet') return
  if (shape === 'skip') {
    if (!isEmpty(value)) found.skipped.push(path)
    return
  }
  if (Array.isArray(shape)) {
    if (!Array.isArray(value)) throw wrongType(value, path, '[]', kind)
    value.forEach((item, index) => inspect(item, shape[0], `${path}[${index}]`, kind, found))
    return
  }
  if (typeof shape === 'object') {
    if (typeof value !== 'object' || Array.isArray(value)) throw wrongType(value, path, 'struct', kind)
    for (const [key, item] of Object.entries(value)) {
      const at = path ? `${path}.${key}` : key
      if (Object.hasOwn(shape, key)) inspect(item, shape[key]!, at, kind, found)
      else found.unknown.push(at)
    }
    return
  }
  if (shape === 'strings') {
    if (typeof value !== 'object' || Array.isArray(value)) throw wrongType(value, path, GO.strings!, kind)
    for (const item of Object.values(value)) if (item !== null && typeof item !== 'string') throw wrongType(item, path, 'string', kind)
    return
  }
  const fits = shape === 'string' ? typeof value === 'string' : shape === 'bool' ? typeof value === 'boolean' : shape === 'int' ? Number.isInteger(value) : typeof value === 'string' || typeof value === 'number'
  if (!fits) throw wrongType(value, path, GO[shape]!, kind)
}
