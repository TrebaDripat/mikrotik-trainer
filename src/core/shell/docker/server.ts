import { bareServer, boot, certText, folder, linkTo, START, text, withFiles } from '../machine'
import { APP_PY, SHOP } from '../shop'
import type { Machine } from '../types'
import { isWrong, loadProject } from './compose/project'
import { up } from './compose/up'
import { readBase, writeBase } from './db'
import { tick } from './engine'
import { composeYaml, DOCKERFILE, DOCKERIGNORE, dotEnv, REQUIREMENTS, SHOP_PACKAGE } from './shop-files'
import { dockerOf } from './state'

/** Учебные серверы с Docker. На самой системе магазина нет: всё, что есть, живёт в контейнерах. */

const DAY = 86_400_000

const SERVICE = `[Unit]
Description=Docker Application Container Engine
After=network-online.target docker.socket containerd.service
Requires=docker.socket

[Service]
Type=notify
ExecStart=/usr/bin/dockerd -H fd:// --containerd=/run/containerd/containerd.sock
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
`
const SOCKET = `[Unit]
Description=Docker Socket for the API

[Socket]
ListenStream=/run/docker.sock
SocketMode=0660
SocketUser=root
SocketGroup=docker

[Install]
WantedBy=sockets.target
`

/** Сервер shop-1 с Docker: ни образов, ни контейнеров, deploy в группе docker. */
export function dockerServer(): Machine {
  const bare = bareServer()
  const deploy = bare.users.deploy!
  const m: Machine = { ...bare, packages: { ...bare.packages, 'docker.io': '29.10.2-0ubuntu1~24.04.1', 'docker-compose-v2': '5.8.1-0ubuntu1~24.04.1', jq: '1.7.1-3build1' }, users: { ...bare.users, deploy: { ...deploy, groups: [...deploy.groups, 'docker'] } } }
  const ready = withFiles(
    { ...m, docker: dockerOf(m) },
    {
      '/usr/bin/dockerd': text('', { mode: 0o755, days: 14 }),
      '/usr/bin/containerd': text('', { mode: 0o755, days: 14 }),
      '/usr/lib/systemd/system/docker.service': text(SERVICE, { days: 14 }),
      '/usr/lib/systemd/system/docker.socket': text(SOCKET, { days: 14 }),
      '/usr/lib/systemd/system/containerd.service': text('[Unit]\nDescription=containerd container runtime\n\n[Service]\nType=notify\nExecStart=/usr/bin/containerd\nRestart=always\nRestartSec=5\n\n[Install]\nWantedBy=multi-user.target\n', { days: 14 }),
      '/etc/docker': folder({ days: 14 }),
      '/run/docker.sock': text('', { mode: 0o660, group: 'docker' }),
      '/var/run': linkTo('/run', { days: 200 }),
      '/var/lib/docker': folder({ mode: 0o710, days: 14 }),
    },
  )
  const started = boot(ready, ['containerd', 'docker'])
  const socket = { name: 'docker.socket', enabled: true, active: 'active' as const, sub: 'listening', pid: null, since: m.boot + 3_000, restarts: 0, loaded: SOCKET }
  return tick({ ...started, units: { ...started.units, 'docker.socket': socket } })
}

/** Папка /opt/shop: исходники, Dockerfile, compose.yaml и .env. Хозяин - deploy. */
export function shopFolder(m: Machine, { version = SHOP.versions.now as string, compose = composeYaml(), env = dotEnv(), files = {} as Record<string, string>, days = 12 } = {}): Machine {
  const look = { owner: 'deploy', days }
  const all: Record<string, string> = { 'app.py': APP_PY(version), ...SHOP_PACKAGE, 'requirements.txt': REQUIREMENTS, Dockerfile: DOCKERFILE, '.dockerignore': DOCKERIGNORE, 'compose.yaml': compose, 'certs/fullchain.pem': certText(START - 26 * DAY, START + 64 * DAY), 'certs/privkey.pem': 'учебный ключ, настоящего здесь нет\n', ...files }
  return withFiles(m, { '/opt/shop': folder(look), ...Object.fromEntries(Object.entries(all).map(([name, body]) => [`/opt/shop/${name}`, text(body, look)])), '/opt/shop/.env': text(env, { ...look, mode: 0o600 }) })
}

/** Поднять магазин из /opt/shop так, будто он работает с давних пор: days - сколько дней назад. */
export function composeUp(m: Machine, { days = 3, orders = SHOP.orders as number, build = false } = {}): Machine {
  const early: Machine = { ...m, now: m.now - days * DAY }
  const project = loadProject(early, 'deploy', {}, { file: '/opt/shop/compose.yaml' })
  if (isWrong(project)) throw new Error(project.error)
  const done = up(early, project, { names: [], build, recreate: false, alone: false, orphans: false, user: 'deploy', tty: true })
  const db = dockerOf(done.m).containers.find((item) => item.service === 'db')
  const base = db && readBase(done.m, db)
  const filled = base ? writeBase(done.m, db.id, { ...base, orders }) : done.m
  return tick({ ...filled, now: m.now })
}

/** Сервер, где магазин описан в /opt/shop/compose.yaml. up - уже поднят и работает третий день. */
export function shopCompose({ up: running = false }: { up?: boolean } = {}): Machine {
  const m = shopFolder(dockerServer())
  return running ? composeUp(m) : m
}
