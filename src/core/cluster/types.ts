/**
 * Учебный кластер Kubernetes. Обычные данные: переживают JSON и меняются только целиком.
 * Время идёт шагами: tick(cluster, мс) продвигает поды, выкатки и серверы так, как это сделали бы контроллеры.
 */
export interface KubeNode {
  name: string
  ip: string
  /** Сервер включён. Кластер узнаёт о выключении не сразу. */
  up: boolean
  ready: boolean
  /** Когда пропал, мс; null - на связи. */
  lostAt: number | null
  /** cordon: новых подов не ставить. */
  cordoned: boolean
  /** Миллиядра и МиБ, доступные подам. */
  cpu: number
  mem: number
  created: number
}

export interface Probe {
  path: string
  port: number
  /** Секунды. */
  delay: number
  period: number
  failures: number
}

export interface EnvVar {
  name: string
  value?: string
  from?: { kind: 'ConfigMap' | 'Secret'; name: string; key: string }
}

export interface ContainerSpec {
  name: string
  image: string
  port: number | null
  env: EnvVar[]
  envFrom: { kind: 'ConfigMap' | 'Secret'; name: string }[]
  /** Миллиядра и МиБ; null - не указано. */
  requests: { cpu: number | null; mem: number | null }
  limits: { cpu: number | null; mem: number | null }
  readiness: Probe | null
  liveness: Probe | null
}

export interface PodTemplate {
  labels: Record<string, string>
  container: ContainerSpec
}

export interface Deployment {
  name: string
  replicas: number
  selector: Record<string, string>
  template: PodTemplate
  strategy: { type: 'RollingUpdate' | 'Recreate'; maxSurge: string; maxUnavailable: string }
  revision: number
  /** Прошлые выпуски, чтобы было куда откатиться. */
  history: { revision: number; template: PodTemplate }[]
  created: number
  /** Когда выкатка последний раз продвинулась: по этому времени она считается застрявшей. */
  progressAt: number
}

export interface ReplicaSet {
  name: string
  deployment: string
  hash: string
  revision: number
  replicas: number
  template: PodTemplate
  created: number
}

/** Почему контейнер не работает - словами kubectl. */
export type Waiting = 'ContainerCreating' | 'ErrImagePull' | 'ImagePullBackOff' | 'CrashLoopBackOff' | 'CreateContainerConfigError'

export interface Pod {
  name: string
  /** ReplicaSet-хозяин; null - под создан руками. */
  owner: string | null
  labels: Record<string, string>
  spec: ContainerSpec
  node: string | null
  ip: string | null
  phase: 'Pending' | 'Running' | 'Succeeded' | 'Failed'
  waiting: Waiting | null
  running: boolean
  ready: boolean
  restarts: number
  created: number
  /** Когда контейнер последний раз запустился. */
  startedAt: number | null
  /** Чем кончился прошлый запуск. */
  last: { code: number; reason: 'Error' | 'OOMKilled' | 'Completed'; at: number; message: string } | null
  /** Когда случится следующая перемена: скачается образ, пройдёт проба, кончится пауза. */
  nextAt: number | null
  /** Под удаляют: с этого времени у него есть 30 секунд закончить дела. */
  deletedAt: number | null
  cpu: number
  mem: number
  log: string[]
  previousLog: string[]
}

export interface Service {
  name: string
  type: 'ClusterIP' | 'NodePort' | 'LoadBalancer'
  selector: Record<string, string>
  port: number
  targetPort: number
  nodePort: number | null
  clusterIp: string
  created: number
}

export interface Ingress {
  name: string
  className: string
  host: string
  rules: { path: string; service: string; port: number }[]
  created: number
}

export interface Config {
  name: string
  data: Record<string, string>
  created: number
}

export interface Hpa {
  name: string
  deployment: string
  min: number
  max: number
  /** Цель по процессору, % от запрошенного. */
  cpu: number
  created: number
}

export interface KubeEvent {
  at: number
  type: 'Normal' | 'Warning'
  reason: string
  /** pod/api-7d9f… */
  object: string
  message: string
  count: number
}

export interface Cluster {
  /** Часы кластера, мс. */
  now: number
  nodes: KubeNode[]
  deployments: Deployment[]
  replicaSets: ReplicaSet[]
  pods: Pod[]
  services: Service[]
  ingresses: Ingress[]
  configMaps: Config[]
  secrets: Config[]
  hpas: Hpa[]
  events: KubeEvent[]
  /** Сколько запросов в секунду шлют покупатели: от этого растёт загрузка подов. */
  load: number
  /** Счётчик для имён: они похожи на случайные, но повторяются от запуска к запуску. */
  seq: number
}

/** Что сейчас видит покупатель: ответ магазина и где запрос остановился. */
export interface KubeVisit {
  status: 200 | 500 | 502 | 503 | null
  /** Имя пода, который ответил. */
  pod: string | null
  /** Где остановился: вход, Service без подов, сам под. */
  stop: 'ingress' | 'service' | 'pod' | null
  note: string
}
