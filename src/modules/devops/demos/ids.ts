/** Живые картинки уроков DevOps. Каждая лежит в своей папке demos/<id>/index.tsx и находится сама. */
export const DEV_DEMO_IDS = [
  // Кто такой DevOps
  'request-chain', 'release-line', 'drift-envs',
  // Сервер и Linux
  'ssh-keys', 'path-walk', 'chmod-switch', 'memory-pressure', 'pipe-line',
  // Путь запроса
  'bind-address', 'status-codes', 'balancer',
  // Скрипты и настройки
  'pipefail', 'cron-clock', 'yaml-indent',
  // Git
  'three-places', 'diverge',
  // Контейнеры
  'container-vs-vm', 'port-map', 'volume-life', 'container-dns',
  // Конвейер и серверы текстом
  'expand-contract', 'secret-mask', 'idempotent',
  // Облака
  'cloud-map', 'cloud-bill',
  // Kubernetes
  'desired-state', 'labels', 'scheduler', 'probe-timer',
  // Наблюдение
  'average-lie', 'alert-threshold', 'error-budget', 'rpo-rto',
] as const

export type DevDemoId = (typeof DEV_DEMO_IDS)[number]
