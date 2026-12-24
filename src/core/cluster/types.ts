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
  /** Здесь живёт управляющая часть. Без неё kubectl молчит и никто ничего не чинит, но готовые поды работают. */
  control?: true
  /** Сервер включили, но он ещё грузится: до этого времени узел молчит. */
  bootAt?: number
  /** Когда ready менялся последний раз. */
  since?: number
  /** Образы, которые узел уже скачал: второй раз качать не надо. */
  images?: string[]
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
  /** Пока она не прошла, две другие пробы не работают. */
  startup?: Probe | null
  /** Имя порта: на него может ссылаться targetPort у Service. */
  portName?: string
  /** Чем заменили обычный запуск образа: sleep 3600. */
  command?: string[]
}

export interface PodTemplate {
  labels: Record<string, string>
  container: ContainerSpec
  /** rollout restart дописывает сюда время: шаблон меняется, и поды создаются заново. */
  annotations?: Record<string, string>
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
  labels?: Record<string, string>
  /** Сколько секунд ждать продвижения; обычно 600. */
  deadline?: number
  /** Номер выпуска, который уже выкатился до конца. */
  rolledOut?: number
  /** Что было шаг назад: по разнице видно, продвинулась ли выкатка. */
  seen?: { updated: number; old: number; ready: number }
  /** Число копий, уже розданное ReplicaSet. */
  sized?: number
  /** Имена переменных из последнего apply. Дописанное командой set env следующий apply не трогает. */
  appliedEnv?: string[]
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
  annotations?: Record<string, string>
  /** Когда начался прошлый запуск. */
  lastStart?: number
  /** Образ сейчас скачивается. */
  pulling?: boolean
  /** Сколько раз подряд не вышло: от этого растёт пауза. */
  tries?: number
  /** Сколько раз подряд не прошли пробы готовности и живости. */
  fails?: { ready: number; live: number }
  /** Проба startup пройдена. */
  booted?: boolean
  /** Переменные, с которыми контейнер стартовал: правка ConfigMap их уже не меняет. */
  env?: Record<string, string>
  /** Что ответил планировщик, когда не нашёл места. */
  refused?: string
  /** Был ли готов, пока узел не замолчал или под не начали удалять: kubectl ещё показывает прежнее 1/1. */
  wasReady?: boolean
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
  labels?: Record<string, string>
  portName?: string
  /** targetPort задан именем порта, а не числом. */
  targetName?: string
}

export interface Ingress {
  name: string
  className: string
  host: string
  rules: { path: string; service: string; port: number }[]
  created: number
  labels?: Record<string, string>
  /** Имя секрета с сертификатом. */
  tls?: string
}

export interface Config {
  name: string
  /** У секрета здесь обычный текст: в base64 его переводит только kubectl. */
  data: Record<string, string>
  created: number
  labels?: Record<string, string>
  /** Вид секрета: Opaque, kubernetes.io/tls. */
  type?: string
}

export interface Hpa {
  name: string
  deployment: string
  min: number
  max: number
  /** Цель по процессору, % от запрошенного. */
  cpu: number
  created: number
  labels?: Record<string, string>
  /** Загрузка при последней проверке, %; null - измерить не вышло. */
  measured?: number | null
  /** Чего хотелось за последние пять минут: вниз идут не раньше, чем тихо было всё это время. */
  wanted?: { at: number; count: number }[]
}

export interface KubeEvent {
  at: number
  type: 'Normal' | 'Warning'
  reason: string
  /** pod/api-7d9f… */
  object: string
  message: string
  count: number
  /** Когда случилось впервые. */
  first?: number
  /** Кто сообщил: kubelet, default-scheduler. */
  from?: string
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
  /** null - ответа не дождались. 404 - дошли, но такой страницы там нет. */
  status: 200 | 404 | 500 | 502 | 503 | null
  /** Имя пода, который ответил или должен был ответить. */
  pod: string | null
  /** Где остановился: вход, Service без подов, сам под. */
  stop: 'ingress' | 'service' | 'pod' | null
  note: string
}
