import type { Cluster } from '@/core/cluster/types'
import type { Forge, Repo } from '@/core/git/types'
import type { EditFile, Manual } from '@/shared/bench/types'
import type { DockerState } from './docker/types'

/**
 * Учебный сервер. Обычные данные: переживают JSON и меняются только целиком.
 * Команды (commands/*.ts) читают его и возвращают новую копию, картинка и проверки заданий его только читают.
 */
interface NodeBase {
  /** Права восьмеричным числом: 0o644. */
  mode: number
  owner: string
  group: string
  /** Когда меняли, мс. */
  mtime: number
}
export interface FileNode extends NodeBase {
  kind: 'file'
  text: string
  /** Настоящий размер в байтах, если text показывает только часть: журнал на 38 ГБ целиком не храним. */
  size?: number
}
export interface DirNode extends NodeBase {
  kind: 'dir'
}
export interface LinkNode extends NodeBase {
  kind: 'link'
  to: string
}
export type FsNode = FileNode | DirNode | LinkNode

/** Диск: полный путь без косой черты на конце - запись. Корень - «/». */
export type Disk = Record<string, FsNode>

export interface User {
  uid: number
  /** Первая группа - основная. */
  groups: string[]
  home: string
  shell: string
  sudo: boolean
}

export interface Port {
  proto: 'tcp' | 'udp'
  /** 0.0.0.0 - слушает всех, 127.0.0.1 - только сам сервер. */
  ip: string
  port: number
}

export interface Proc {
  pid: number
  ppid: number
  user: string
  /** Командная строка целиком, как в ps. */
  command: string
  /** Доля процессора, %. */
  cpu: number
  /** Память, МБ. */
  mem: number
  started: number
  /** S - ждёт, R - работает, Z - зомби. */
  stat: string
  /** Служба, которой принадлежит процесс. */
  unit?: string
  ports: Port[]
  /** Контейнер, внутри которого он живёт: снаружи процесс тоже виден. */
  container?: string
  /** Файлы, которые держит открытыми; удалённый, но открытый файл место не отдаёт. */
  open?: { path: string; size: number; deleted: boolean }[]
  /** Настройки программы, запущенной руками; у службы они лежат в Unit.running. */
  running?: Record<string, string>
  /** Когда закончится сам, мс: sleep в фоне. */
  until?: number
}

/** Служба systemd. */
export interface Unit {
  /** Имя с хвостом: shop-api.service. */
  name: string
  enabled: boolean
  active: 'active' | 'inactive' | 'failed' | 'activating'
  /** running, exited, dead, failed, auto-restart. */
  sub: string
  /** Чем закончился главный процесс: 1/FAILURE, 203/EXEC. */
  status?: string
  pid: number | null
  since: number
  restarts: number
  /** Файл службы, каким его прочитал systemd: после правки нужен daemon-reload. */
  loaded: string
  /** Настройки, с которыми программа работает сейчас: правка файла не действует до reload или restart. */
  running?: Record<string, string>
}

export interface JournalLine {
  at: number
  /** nginx.service; у строк ядра и чужих программ пусто. */
  unit?: string
  /** Кто пишет: systemd[1], python3[1157], kernel. */
  who: string
  text: string
  level: 'info' | 'warning' | 'err'
}

export interface Machine {
  host: string
  ip: string
  /** Кто сидит в терминале. */
  user: string
  cwd: string
  /** Прошлая папка, для cd -. */
  oldCwd: string
  /** Переменные оболочки; в окружение программ попадают только exported. */
  vars: Record<string, string>
  exported: string[]
  /** Часы сервера, мс. */
  now: number
  boot: number
  /** Код выхода последней команды. */
  last: number
  history: string[]
  users: Record<string, User>
  disk: Disk
  /** Размер диска и то, что на нём занято невидимым: системой, базой. Байты. */
  diskSize: number
  diskBase: number
  cpus: number
  /** МБ. */
  memTotal: number
  memBase: number
  procs: Proc[]
  nextPid: number
  units: Record<string, Unit>
  journal: JournalLine[]
  /** Установленные пакеты: имя - версия. */
  packages: Record<string, string>
  /** Расписания cron по пользователям; строки как в crontab -l. */
  crontabs: Record<string, string>
  /** Имена, которые сервер умеет превратить в адрес. */
  dns: Record<string, string>
  /** Сетевой экран ufw: включён ли, какие порты открыты снаружи и для каких записан явный отказ. */
  firewall: { on: boolean; allow: number[]; deny?: number[] }
  /** Заказы магазина в базе: по ним видно, пишется ли она и целы ли данные. */
  orders: number
  docker: DockerState | null
  /** Хранилища Git: папка проекта - его история. Сами файлы лежат на диске. */
  repos: Record<string, Repo>
  /** Общий сервер Git; null - его нет. */
  forge: Forge | null
  /** Кластер, с которым говорит kubectl; null - не настроен. */
  kube: Cluster | null
}

// ---------- команды ----------

export interface Ctx {
  m: Machine
  /** Каким именем вызвали. */
  name: string
  /** Слова после имени, уже раскрытые: переменные подставлены, звёздочки развёрнуты. */
  args: string[]
  /** От чьего имени: с sudo это root. */
  user: string
  /** Окружение программы. */
  env: Record<string, string>
  /** Ответ предыдущей команды в трубе или файл после «<»; null - ввода нет. */
  stdin: string | null
  /** Ответ идёт прямо на экран: можно раскрашивать и ставить в колонки. */
  tty: boolean
  /** Поток ошибок тоже идёт на экран, а не в файл. */
  errTty?: boolean
  /** Строка кончилась знаком «&»: программа не держит терминал. */
  background?: true
}

export interface Result {
  /** Обычный ответ. С переводом строки в конце, как у настоящих программ. */
  out?: string
  /** Поток ошибок: в трубу и в «>» он не попадает. */
  err?: string
  /** Код выхода; по умолчанию 0. */
  code?: number
  /** Новое состояние сервера, если команда что-то поменяла. */
  m?: Machine
  clear?: true
  edit?: EditFile
}

export interface Command {
  run: (ctx: Ctx) => Result
  manual: Manual
  /** Пакет, без которого команды нет: docker.io, nginx, jq. */
  pkg?: string
  /** Как программа жалуется, когда некуда писать ответ; обычные утилиты говорят «write error». */
  full?: string
  /** Встроена в оболочку: which её не находит, sudo не запускает. */
  builtin?: true
  /** Чем продолжить последнее слово по Tab, если это не файл: имена служб, контейнеров, подкоманды. words - уже набранные слова после имени. */
  complete?: (m: Machine, words: string[]) => string[]
}

/** Что экспортирует каждый файл commands/*.ts. */
export interface CommandFile {
  /** Заголовок в help: «Файлы и папки». */
  topic: string
  commands: Record<string, Command>
}

// ---------- программы ----------

export interface Started {
  ok: boolean
  /** Код провала: 1/FAILURE, 203/EXEC. */
  status?: string
  /** Что программа успела сказать в журнал. */
  log: string[]
  ports?: Port[]
  cpu?: number
  mem?: number
  /** Настройки, с которыми она стартовала. */
  running?: Record<string, string>
}

export interface StartCtx {
  /** От чьего имени запущена. */
  user: string
  env: Record<string, string>
  cwd: string
  command: string
}

/** Как ведёт себя программа, которую запускает служба, человек или контейнер. */
export interface Program {
  match: (command: string) => boolean
  start: (m: Machine, ctx: StartCtx) => Started
}
