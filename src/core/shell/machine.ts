import { join, parentOf } from './fs'
import { APP_PY, SHOP } from './shop'
import { daemonReload, startUnit } from './systemd'
import type { Disk, FsNode, Machine } from './types'

/** Учебный сервер из коробки и помощники, которыми задания меняют его под себя. */

/** Вторник, 16 марта 2027, 10:15 по UTC. */
export const START = Date.UTC(2027, 2, 16, 10, 15, 0)
const DAY = 86_400_000
export const GB = 1024 ** 3
export const MB = 1024 ** 2

interface Look {
  mode?: number
  owner?: string
  group?: string
  /** Сколько дней назад меняли. */
  days?: number
  size?: number
}
type Entry = string | { dir: true; look?: Look } | { text: string; look?: Look } | { link: string; look?: Look }

/** Папка с особыми правами. */
export const folder = (look: Look = {}): Entry => ({ dir: true, look })
/** Файл с особыми правами, владельцем, возрастом или размером. */
export const text = (body: string, look: Look = {}): Entry => ({ text: body, look })
export const linkTo = (to: string, look: Look = {}): Entry => ({ link: to, look })

/** Добавить на сервер файлы от имени системы. Недостающие папки появляются сами, владелец у них тот же, что у файла. */
export function withFiles(m: Machine, files: Record<string, Entry>): Machine {
  const disk: Disk = { ...m.disk }
  for (const [path, entry] of Object.entries(files)) {
    const body = typeof entry === 'string' ? { text: entry } : entry
    const { mode, owner = 'root', group = owner === 'root' ? 'root' : (m.users[owner]?.groups[0] ?? owner), days = 0, size }: Look = body.look ?? {}
    const base = { owner, group, mtime: m.now - days * DAY }
    const lost: string[] = []
    for (let dir = parentOf(path); !disk[dir]; dir = parentOf(dir)) lost.push(dir)
    for (const dir of lost.reverse()) disk[dir] = { kind: 'dir', mode: 0o755, ...base }
    const node: FsNode = 'text' in body ? { kind: 'file', text: body.text, mode: mode ?? 0o644, ...base, ...(size !== undefined && { size }) } : 'link' in body ? { kind: 'link', to: body.link, mode: 0o777, ...base } : { kind: 'dir', mode: mode ?? 0o755, ...base }
    disk[path] = node
  }
  return { ...m, disk }
}

/** Убрать файлы или папки целиком, без вопросов о правах. */
export const withoutFiles = (m: Machine, ...paths: string[]): Machine => ({ ...m, disk: Object.fromEntries(Object.entries(m.disk).filter(([at]) => !paths.some((path) => at === path || at.startsWith(`${path}/`)))) })

export const NGINX_SITE = `server {
    listen 80;
    server_name shop.example;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name shop.example;

    ssl_certificate     /etc/letsencrypt/live/shop.example/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/shop.example/privkey.pem;

    root /var/www/shop;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
`

export const NGINX_MAIN = `user www-data;
worker_processes auto;
pid /run/nginx.pid;

events {
    worker_connections 768;
}

http {
    sendfile on;
    include /etc/nginx/mime.types;
    default_type application/octet-stream;
    access_log /var/log/nginx/access.log;
    error_log /var/log/nginx/error.log;
    gzip on;
    include /etc/nginx/sites-enabled/*;
}
`

export const API_UNIT = `[Unit]
Description=Shop API
After=network.target postgresql.service

[Service]
User=shop
WorkingDirectory=/opt/shop
EnvironmentFile=/etc/shop/app.env
ExecStart=/usr/bin/python3 /opt/shop/app.py
Restart=on-failure
RestartSec=1

[Install]
WantedBy=multi-user.target
`

const unit = (about: string, start: string, more = '') => `[Unit]
Description=${about}
After=network.target

[Service]
${more}ExecStart=${start}

[Install]
WantedBy=multi-user.target
`

export const DATABASE_URL = `postgresql://${SHOP.database.user}:${SHOP.database.password}@localhost:5432/${SHOP.database.name}`

export const APP_ENV = `PORT=8080
HOST=127.0.0.1
DATABASE_URL=${DATABASE_URL}
`

export const INDEX_HTML = `<!doctype html>
<html lang="ru">
<head><meta charset="utf-8"><title>Магазин кружек</title></head>
<body>
<h1>Кружки для тех, кто дежурит</h1>
<div id="catalog">Загружаю каталог…</div>
<script src="/shop.js"></script>
</body>
</html>
`

/** Учебный сертификат: внутри написано, до какого дня он годен. */
export const certText = (from: number, until: number) => `subject=CN = shop.example
issuer=C = US, O = Let's Encrypt, CN = R12
notBefore=${new Date(from).toUTCString().replace(/^\w+, (\d+) (\w+) (\d+) (\S+) GMT$/, '$2 $1 $4 $3 GMT')}
notAfter=${new Date(until).toUTCString().replace(/^\w+, (\d+) (\w+) (\d+) (\S+) GMT$/, '$2 $1 $4 $3 GMT')}
-----BEGIN CERTIFICATE-----
учебный сертификат, настоящих ключей здесь нет
-----END CERTIFICATE-----
`

const stampLog = (at: number) => {
  const [, day = '', month = '', year = '', time = ''] = /(\d\d) (\w{3}) (\d{4}) (\S+)/.exec(new Date(at).toUTCString()) ?? []
  return `${day}/${month}/${year}:${time} +0000`
}

/** Обычное утро магазина в журнале nginx. */
function accessLog(now: number): string {
  const visitors = ['198.51.100.23', '198.51.100.77', '203.0.113.140', '198.51.100.9', '203.0.113.51']
  const pages = ['/', '/shop.js', '/api/products', '/', '/api/products', '/api/orders']
  return Array.from({ length: 60 }, (_, index) => {
    const page = pages[index % pages.length]!
    const post = page === '/api/orders'
    return `${visitors[(index * 7) % visitors.length]} - - [${stampLog(now - (60 - index) * 41_000)}] "${post ? 'POST' : 'GET'} ${page} HTTP/1.1" ${post ? 201 : 200} ${page === '/' ? 312 : post ? 33 : 241} "-" "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"\n`
  }).join('')
}

const BLANK: Machine = {
  host: SHOP.server.name,
  ip: SHOP.server.ip,
  user: 'deploy',
  cwd: '/home/deploy',
  oldCwd: '/home/deploy',
  vars: {},
  exported: [],
  now: START,
  boot: START - 41 * DAY - 3 * 3_600_000,
  last: 0,
  history: [],
  users: {
    root: { uid: 0, groups: ['root'], home: '/root', shell: '/bin/bash', sudo: true },
    deploy: { uid: 1000, groups: ['deploy', 'adm', 'sudo'], home: '/home/deploy', shell: '/bin/bash', sudo: true },
    shop: { uid: 998, groups: ['shop'], home: '/opt/shop', shell: '/usr/sbin/nologin', sudo: false },
    'www-data': { uid: 33, groups: ['www-data'], home: '/var/www', shell: '/usr/sbin/nologin', sudo: false },
    postgres: { uid: 114, groups: ['postgres'], home: '/var/lib/postgresql', shell: '/bin/bash', sudo: false },
  },
  disk: { '/': { kind: 'dir', mode: 0o755, owner: 'root', group: 'root', mtime: START - 200 * DAY } },
  diskSize: 40 * GB,
  diskBase: 11.2 * GB,
  cpus: 2,
  memTotal: 3915,
  memBase: 412,
  procs: [],
  nextPid: 812,
  units: {},
  journal: [],
  packages: { nginx: '1.24.0-2ubuntu7', 'postgresql-16': '16.11-0ubuntu0.24.04.1', python3: '3.12.3-0ubuntu2', curl: '8.5.0-2ubuntu10.6', openssl: '3.0.13-0ubuntu3.6', cron: '3.0pl1-184ubuntu2', jq: '1.7.1-3build1' },
  crontabs: {},
  dns: { localhost: '127.0.0.1', 'shop-1': '127.0.1.1', 'shop.example': SHOP.publicIp, 'registry.shop.example': '10.0.0.40', 'archive.ubuntu.com': '198.51.100.40' },
  firewall: { on: true, allow: [22, 80, 443] },
  orders: SHOP.orders,
  docker: null,
  repos: {},
  forge: null,
  kube: null,
}

/** Голая Ubuntu: система, пользователь deploy и ничего больше. Для заданий, где всё ставят с нуля. */
export function bareServer(): Machine {
  const m: Machine = { ...BLANK, packages: { python3: '3.12.3-0ubuntu2', curl: '8.5.0-2ubuntu10.6', openssl: '3.0.13-0ubuntu3.6', cron: '3.0pl1-184ubuntu2' }, orders: 0 }
  const files = withFiles(m, {
    '/bin': linkTo('usr/bin', { days: 200 }),
    '/boot': folder({ days: 60 }),
    '/dev': folder(),
    '/etc/hostname': text('shop-1\n', { days: 200 }),
    '/etc/hosts': text('127.0.0.1 localhost\n127.0.1.1 shop-1\n', { days: 200 }),
    '/etc/os-release': text('PRETTY_NAME="Ubuntu 24.04.4 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nVERSION="24.04.4 LTS (Noble Numbat)"\nVERSION_CODENAME=noble\nID=ubuntu\n', { days: 60 }),
    '/etc/passwd': text(Object.entries(m.users).map(([name, user]) => `${name}:x:${user.uid}:${user.uid}::${user.home}:${user.shell}\n`).join(''), { days: 120 }),
    '/etc/shadow': text('root:*:20000:0:99999:7:::\n', { mode: 0o640, group: 'shadow', days: 120 }),
    '/etc/ssh/sshd_config': text('Include /etc/ssh/sshd_config.d/*.conf\nPort 22\nPermitRootLogin prohibit-password\nPasswordAuthentication no\nKbdInteractiveAuthentication no\nUsePAM yes\n', { days: 120 }),
    '/etc/systemd/system': folder({ days: 90 }),
    '/etc/crontab': text('SHELL=/bin/sh\n17 * * * * root cd / && run-parts --report /etc/cron.hourly\n', { days: 200 }),
    '/home/deploy/.bashrc': text('alias ll="ls -la"\n', { owner: 'deploy', days: 120 }),
    '/home/deploy/.ssh': folder({ owner: 'deploy', mode: 0o700, days: 120 }),
    '/home/deploy/.ssh/authorized_keys': text('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIUchebnyKlyuch deploy@laptop\n', { owner: 'deploy', mode: 0o600, days: 120 }),
    '/opt': folder({ days: 200 }),
    '/proc': folder(),
    '/root': folder({ mode: 0o700, days: 120 }),
    '/run': folder(),
    '/srv': folder({ days: 200 }),
    '/tmp': folder({ mode: 0o1777 }),
    '/usr/bin/python3': text('', { mode: 0o755, days: 60 }),
    '/usr/bin/bash': text('', { mode: 0o755, days: 60 }),
    '/usr/sbin/cron': text('', { mode: 0o755, days: 60 }),
    '/usr/sbin/sshd': text('', { mode: 0o755, days: 60 }),
    '/usr/local/bin': folder({ days: 200 }),
    '/usr/lib/systemd/system/ssh.service': text(unit('OpenBSD Secure Shell server', '/usr/sbin/sshd -D'), { days: 60 }),
    '/usr/lib/systemd/system/cron.service': text(unit('Regular background program processing daemon', '/usr/sbin/cron -f -P'), { days: 60 }),
    '/var/log/auth.log': text('', { mode: 0o640, owner: 'root', group: 'adm' }),
    '/var/log/syslog': text('', { mode: 0o640, owner: 'root', group: 'adm' }),
    '/var/lib': folder({ days: 90 }),
  })
  return boot(files, ['ssh', 'cron'])
}

/** Поднять службы при подготовке стенда: они работают с давних пор, а не с этой секунды. */
export function boot(m: Machine, names: string[]): Machine {
  const early: Machine = { ...m, now: m.boot + 4_000 }
  const started = names.reduce((now, name) => {
    const { m: next } = startUnit(now, name)
    const full = Object.values(next.units).find((item) => item.name === (name.includes('.') ? name : `${name}.service`))
    return full ? { ...next, now: next.now + 700, units: { ...next.units, [full.name]: { ...full, enabled: true } } } : next
  }, early)
  return { ...started, now: m.now }
}

/** Сервер магазина shop-1: nginx, api, worker и база работают прямо на нём, без контейнеров. */
export function shopServer(): Machine {
  const bare = bareServer()
  const m: Machine = { ...bare, packages: BLANK.packages, orders: SHOP.orders }
  const files = withFiles(m, {
    '/etc/nginx/nginx.conf': text(NGINX_MAIN, { days: 90 }),
    '/etc/nginx/mime.types': text('types { text/html html; }\n', { days: 90 }),
    '/etc/nginx/sites-available/shop': text(NGINX_SITE, { days: 34 }),
    '/etc/nginx/sites-enabled/shop': linkTo('/etc/nginx/sites-available/shop', { days: 34 }),
    '/etc/letsencrypt/live/shop.example/fullchain.pem': text(certText(START - 26 * DAY, START + 64 * DAY), { days: 26 }),
    '/etc/letsencrypt/live/shop.example/privkey.pem': text('учебный ключ, настоящего здесь нет\n', { mode: 0o600, days: 26 }),
    '/etc/shop/app.env': text(APP_ENV, { mode: 0o640, group: 'shop', days: 34 }),
    '/etc/systemd/system/shop-api.service': text(API_UNIT, { days: 34 }),
    '/etc/systemd/system/shop-worker.service': text(API_UNIT.replace('Shop API', 'Shop worker').replace('app.py', 'worker.py'), { days: 34 }),
    '/home/deploy/notes.txt': text('Сервер магазина shop-1.\nПрограмма: /opt/shop, настройки: /etc/shop/app.env\nСлужбы: nginx, shop-api, shop-worker, postgresql\nКопии базы: /srv/backups\n', { owner: 'deploy', days: 33 }),
    '/home/deploy/releases': folder({ owner: 'deploy', days: 12 }),
    '/opt/shop/app.py': text(APP_PY(SHOP.versions.now), { owner: 'shop', days: 12 }),
    '/opt/shop/worker.py': text('import os\nfrom shop.mail import run\n\nVERSION = "1.4.2"\nDATABASE_URL = os.environ["DATABASE_URL"]\n\nrun(DATABASE_URL)\n', { owner: 'shop', days: 12 }),
    '/opt/shop/requirements.txt': text('psycopg==3.2.10\nredis==6.4.0\n', { owner: 'shop', days: 12 }),
    '/opt/shop/shop': folder({ owner: 'shop', days: 12 }),
    '/srv/backups': folder({ owner: 'deploy', days: 1 }),
    '/usr/sbin/nginx': text('', { mode: 0o755, days: 60 }),
    '/usr/lib/postgresql/16/bin/postgres': text('', { mode: 0o755, days: 60 }),
    '/usr/lib/systemd/system/nginx.service': text(unit('A high performance web server and a reverse proxy server', '/usr/sbin/nginx -g "daemon on; master_process on;"', 'Type=forking\nExecReload=/usr/sbin/nginx -s reload\n'), { days: 60 }),
    '/usr/lib/systemd/system/postgresql.service': text(unit('PostgreSQL RDBMS', '/usr/lib/postgresql/16/bin/postgres -D /var/lib/postgresql/16/main', 'Type=notify\nUser=postgres\n'), { days: 60 }),
    '/var/lib/postgresql/16/main': folder({ owner: 'postgres', mode: 0o700, days: 1 }),
    '/var/log/nginx': folder({ owner: 'root', group: 'adm', mode: 0o755, days: 1 }),
    '/var/log/nginx/access.log': text(accessLog(START), { mode: 0o640, owner: 'www-data', group: 'adm' }),
    '/var/log/nginx/error.log': text('', { mode: 0o640, owner: 'www-data', group: 'adm' }),
    '/var/www/shop/index.html': text(INDEX_HTML, { days: 34 }),
    '/var/www/shop/shop.js': text('fetch("/api/products").then((r) => r.json()).then(show)\n', { days: 34 }),
  })
  return boot(files, ['postgresql', 'shop-api', 'shop-worker', 'nginx'])
}

/** Ноутбук разработчика: на нём живут Git, Docker и kubectl. Папки проекта добавляет стенд. */
export function laptop(): Machine {
  const bare = bareServer()
  const m: Machine = {
    ...bare,
    host: 'laptop',
    ip: '192.168.88.10',
    user: 'dev',
    cwd: '/home/dev',
    oldCwd: '/home/dev',
    users: { ...bare.users, dev: { uid: 1000, groups: ['dev', 'sudo'], home: '/home/dev', shell: '/bin/bash', sudo: true } },
    procs: [],
    units: {},
    journal: [],
    firewall: { on: false, allow: [] },
  }
  return withFiles(withoutFiles(m, '/home/deploy'), { '/home/dev': folder({ owner: 'dev', days: 90 }) })
}

/** Правка файла от имени системы: удобно, чтобы сломать стенд. */
export function patchFile(m: Machine, path: string, change: (body: string) => string): Machine {
  const node = m.disk[path]
  if (node?.kind !== 'file') throw new Error(`на стенде нет файла ${path}`)
  return { ...m, disk: { ...m.disk, [path]: { ...node, text: change(node.text), size: undefined } } }
}

export { daemonReload, join }
