import type { Port } from '../types'

/** Docker на учебном сервере. Поведение - в docker/*.ts, здесь только данные. */
export interface Layer {
  /** Отпечаток слоя: одинаковые слои у разных образов лежат на диске один раз. */
  id: string
  /** Строка Dockerfile, из которой слой вышел. */
  step: string
  /** Байты в распакованном виде; 0 - строка поменяла только настройки. */
  size: number
  /** Байты в сжатом виде: столько качают из реестра. */
  packed: number
  /** Когда слой сделали: слои основы старше своих. */
  created: number
}

/** Проверка здоровья: HEALTHCHECK в Dockerfile, healthcheck в Compose. Времена в секундах. */
export interface Health {
  /** Команда по словам; CMD-SHELL превращается в sh -c. */
  test: string[]
  interval: number
  startPeriod: number
  retries: number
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
  /** Файлы приложения внутри образа: путь - текст. Папка - путь с чертой на конце. */
  files: Record<string, string>
  /** Система внутри: от неё зависит, есть ли в образе bash, ping и curl. */
  base: 'debian' | 'ubuntu' | 'alpine' | 'none'
  /** Программы сверх тех, что есть в самой системе. */
  tools: string[]
  /** Папки, для которых образ просит том: VOLUME. Не дали свой - Docker заведёт безымянный. */
  volumes: string[]
  health: Health | null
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

  /** ENTRYPOINT и CMD вместе, по словам. */
  argv: string[]
  user: string
  workdir: string
  /** Порты, которые образ только называет: EXPOSE. */
  exposed: number[]
  healthcheck: Health | null
  /** С какого момента проверка здоровья не проходит. */
  sickSince: number | null
  /** Когда программа внутри закончилась. */
  finished: number
  /** У restarting: когда Docker попробует снова. */
  nextTry: number
  /** Остановлен руками: такой сам не поднимается. */
  byHand: boolean
  /** --rm */
  autoRemove: boolean
  /** --init */
  init: boolean
  /** Номер главного процесса на сервере: изнутри он всегда первый, снаружи обычный. */
  pid: number | null
  /** Адреса в сетях; есть только у работающего. */
  ips: Record<string, string>
  /** Кто внутри ждёт гостей. */
  listen: Port[]
  /** Настройки, с которыми программа внутри работает сейчас. */
  running?: Record<string, string>
  /** Что из файлов образа внутри удалили. */
  gone: string[]
  /** Compose: отпечаток настроек, с которыми он создан. Поменялись - контейнер пересоздают. */
  config?: string
}

export interface Volume {
  name: string
  created: number
  files: Record<string, string>
  /** Сколько заказов лежит в базе внутри этого тома. */
  orders?: number
  /** Завёл сам Docker, имени никто не давал. */
  anonymous: boolean
  project?: string
}

export interface Network {
  id: string
  name: string
  driver: 'bridge' | 'host' | 'null'
  subnet: string
  created: number
  project?: string
}

export interface DockerState {
  images: Image[]
  containers: Container[]
  volumes: Volume[]
  networks: Network[]
  /** Собранные раньше шаги: ключ кэша каждого шага. */
  cache: string[]
  nextId: number
  /** Номер процесса dockerd, который всё это запускал. Сменился - значит, Docker перезапускали. */
  daemon: number | null
}
