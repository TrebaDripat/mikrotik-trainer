/** Docker на учебном сервере. Поведение - в docker/*.ts, здесь только данные. */
export interface Layer {
  /** Строка Dockerfile, из которой слой вышел. */
  step: string
  /** Байты. */
  size: number
}

export interface Image {
  /** Полный sha256 без приставки: 64 знака. */
  id: string
  /** nginx:1.29, registry.shop.example/api:1.4.2. Пусто - осиротевший образ <none>. */
  tags: string[]
  created: number
  layers: Layer[]
  /** Что запускается и с какими настройками. */
  cmd: string[]
  entrypoint: string[]
  env: Record<string, string>
  user: string
  workdir: string
  expose: number[]
  /** Файлы приложения внутри образа: путь - текст. */
  files: Record<string, string>
}

export interface Mount {
  kind: 'volume' | 'bind'
  /** Имя тома или путь на сервере. */
  from: string
  to: string
  readonly: boolean
}

export interface Container {
  id: string
  name: string
  image: string
  imageId: string
  command: string
  created: number
  started: number
  /** exited - остановлен, restarting - падает и поднимается по кругу. */
  state: 'running' | 'exited' | 'restarting' | 'created'
  exitCode: number
  oom: boolean
  restarts: number
  restart: 'no' | 'always' | 'unless-stopped' | 'on-failure'
  health: 'none' | 'starting' | 'healthy' | 'unhealthy'
  env: Record<string, string>
  /** Проброшенные порты: слева сервер, справа контейнер. */
  ports: { ip: string; host: number; inner: number }[]
  mounts: Mount[]
  networks: string[]
  /** Имена, по которым его видят соседи по сети. */
  aliases: string[]
  /** МБ; 0 - без ограничения. */
  memLimit: number
  cpu: number
  mem: number
  log: { at: number; text: string; err: boolean }[]
  /** Изменения поверх образа: пропадут вместе с контейнером. */
  files: Record<string, string>
  /** Проект и служба Compose. */
  project?: string
  service?: string
}

export interface Volume {
  name: string
  created: number
  files: Record<string, string>
  /** Сколько заказов лежит в базе внутри этого тома. */
  orders?: number
}

export interface Network {
  id: string
  name: string
  driver: 'bridge' | 'host' | 'null'
  subnet: string
}

export interface DockerState {
  images: Image[]
  containers: Container[]
  volumes: Volume[]
  networks: Network[]
  /** Собранные раньше шаги: ключ кэша каждого шага. */
  cache: string[]
  nextId: number
}
