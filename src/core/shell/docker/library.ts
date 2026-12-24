import { INDEX_HTML, START } from '../machine'
import { APP_PY, SHOP } from '../shop'
import { REQUIREMENTS, SHOP_PACKAGE, WEB_CONF, WORKER_PY } from './shop-files'
import { fullRef, longRef, splitRef } from './state'
import { hex } from './text'
import type { Image, Layer } from './types'

/** Реестры, из которых учебный сервер умеет качать: самое ходовое с Docker Hub и образы магазина. */

const DAY = 86_400_000
const MB = 1e6

/** Строка рецепта, распакованный и сжатый размер в мегабайтах. */
type Piece = [step: string, size: number, packed: number]
interface Recipe {
  /** Первый тег основной, остальные указывают на тот же образ. */
  tags: string[]
  base: Image['base']
  pieces: Piece[]
  days: number
  cmd?: string[]
  entrypoint?: string[]
  env?: Record<string, string>
  user?: string
  workdir?: string
  expose?: number[]
  tools?: string[]
  volumes?: string[]
  files?: Record<string, string>
}

const DEBIAN: Piece = ["# debian.sh --arch 'amd64' out/ 'trixie' '@17…", 78.6, 29.8]
const ALPINE: Piece = ['ADD alpine-minirootfs-x86_64.tar.gz / # buildk…', 8.6, 3.8]
const SYSTEM: Record<Image['base'], string> = {
  debian: 'PRETTY_NAME="Debian GNU/Linux 13 (trixie)"\nNAME="Debian GNU/Linux"\nVERSION_ID="13"\nVERSION="13 (trixie)"\nVERSION_CODENAME=trixie\nID=debian\n',
  ubuntu: 'PRETTY_NAME="Ubuntu 24.04.4 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nVERSION="24.04.4 LTS (Noble Numbat)"\nVERSION_CODENAME=noble\nID=ubuntu\n',
  alpine: 'NAME="Alpine Linux"\nID=alpine\nVERSION_ID=3.22.2\nPRETTY_NAME="Alpine Linux v3.22"\n',
  none: '',
}
const passwd = (base: Image['base'], more = '') => `root:x:0:0:root:/root:${base === 'alpine' ? '/bin/sh' : '/bin/bash'}\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\nnobody:x:65534:65534:nobody:/nonexistent:/usr/sbin/nologin\n${more}`

const NGINX_PAGE = '<!DOCTYPE html>\n<html>\n<head>\n<title>Welcome to nginx!</title>\n</head>\n<body>\n<h1>Welcome to nginx!</h1>\n<p>If you see this page, the nginx web server is successfully installed and\nworking.</p>\n</body>\n</html>\n'
const NGINX_DEFAULT = `server {
    listen       80;
    listen  [::]:80;
    server_name  localhost;

    location / {
        root   /usr/share/nginx/html;
        index  index.html index.htm;
    }

    error_page   500 502 503 504  /50x.html;
    location = /50x.html {
        root   /usr/share/nginx/html;
    }
}
`
const NGINX_CONF = `user  nginx;
worker_processes  auto;

error_log  /var/log/nginx/error.log notice;
pid        /run/nginx.pid;

events {
    worker_connections  1024;
}

http {
    include       /etc/nginx/mime.types;
    default_type  application/octet-stream;
    sendfile        on;
    keepalive_timeout  65;

    include /etc/nginx/conf.d/*.conf;
}
`

const nginx = (version: string, tags: string[], alpine: boolean, days: number): Recipe => ({
  tags,
  base: alpine ? 'alpine' : 'debian',
  days,
  pieces: [alpine ? ALPINE : DEBIAN, [`ENV NGINX_VERSION=${version}`, 0, 0], ['RUN /bin/sh -c set -x && groupadd --system -…', alpine ? 44.2 : 107.3, alpine ? 18.1 : 42.5], ['COPY docker-entrypoint.sh / # buildkit', 0.0016, 0.0006], ['ENTRYPOINT ["/docker-entrypoint.sh"]', 0, 0], ['EXPOSE map[80/tcp:{}]', 0, 0], ['STOPSIGNAL SIGQUIT', 0, 0], ['CMD ["nginx" "-g" "daemon off;"]', 0, 0]],
  cmd: ['nginx', '-g', 'daemon off;'],
  entrypoint: ['/docker-entrypoint.sh'],
  env: { NGINX_VERSION: version },
  expose: [80],
  tools: ['nginx', 'curl'],
  files: {
    '/etc/passwd': passwd(alpine ? 'alpine' : 'debian', 'nginx:x:101:101:nginx user:/nonexistent:/bin/false\n'),
    '/etc/nginx/nginx.conf': NGINX_CONF,
    '/etc/nginx/mime.types': 'types { text/html html; }\n',
    '/etc/nginx/conf.d/default.conf': NGINX_DEFAULT,
    '/usr/share/nginx/html/index.html': NGINX_PAGE,
    '/usr/share/nginx/html/50x.html': '<!DOCTYPE html>\n<html>\n<head>\n<title>Error</title>\n</head>\n<body>\n<h1>An error occurred.</h1>\n</body>\n</html>\n',
    '/docker-entrypoint.d/': '',
    '/docker-entrypoint.sh': '#!/bin/sh\n# готовит настройки и передаёт управление nginx\nexec "$@"\n',
    '/var/log/nginx/': '',
  },
})

const postgres = (major: number, version: string, tags: string[], alpine: boolean, days: number): Recipe => {
  // С 18-й версии данные лежат в папке с номером версии, и том ставят на уровень выше.
  const [home, data] = major >= 18 ? ['/var/lib/postgresql', `/var/lib/postgresql/${major}/docker`] : ['/var/lib/postgresql/data', '/var/lib/postgresql/data']
  return {
    tags,
    base: alpine ? 'alpine' : 'debian',
    days,
    pieces: [alpine ? ALPINE : DEBIAN, [`ENV PG_MAJOR=${major}`, 0, 0], ['RUN /bin/sh -c set -ex; export PYTHONDONTWRI…', alpine ? 279.8 : 377.1, alpine ? 100.2 : 126.1], [`ENV PGDATA=${data}`, 0, 0], [`VOLUME [${home}]`, 0, 0], ['COPY docker-entrypoint.sh /usr/local/bin/ # b…', 0.0145, 0.0046], ['ENTRYPOINT ["docker-entrypoint.sh"]', 0, 0], ['EXPOSE map[5432/tcp:{}]', 0, 0], ['CMD ["postgres"]', 0, 0]],
    cmd: ['postgres'],
    entrypoint: ['docker-entrypoint.sh'],
    env: { PG_MAJOR: String(major), PG_VERSION: version, PGDATA: data },
    expose: [5432],
    tools: ['postgres', 'psql', 'pg_dump', 'pg_isready'],
    volumes: [home],
    files: { '/etc/passwd': passwd(alpine ? 'alpine' : 'debian', 'postgres:x:999:999::/var/lib/postgresql:/bin/bash\n'), '/docker-entrypoint-initdb.d/': '', [`${home}/`]: '' },
  }
}

const redis = (version: string, tags: string[], alpine: boolean): Recipe => ({
  tags,
  base: alpine ? 'alpine' : 'debian',
  days: 23,
  pieces: [alpine ? ALPINE : DEBIAN, ['RUN /bin/sh -c set -eux; apk add --no-cache…', alpine ? 60.1 : 58.9, alpine ? 25.9 : 23.4], ['VOLUME [/data]', 0, 0], ['WORKDIR /data', 0, 0], ['ENTRYPOINT ["docker-entrypoint.sh"]', 0, 0], ['EXPOSE map[6379/tcp:{}]', 0, 0], ['CMD ["redis-server"]', 0, 0]],
  cmd: ['redis-server'],
  entrypoint: ['docker-entrypoint.sh'],
  env: { REDIS_VERSION: version },
  workdir: '/data',
  expose: [6379],
  tools: ['redis-server', 'redis-cli'],
  volumes: ['/data'],
  files: { '/etc/passwd': passwd(alpine ? 'alpine' : 'debian', 'redis:x:999:1000::/home/redis:/bin/sh\n') },
})

export const sitePackages = (python: string) => `/usr/local/lib/python${python.split('.').slice(0, 2).join('.')}/site-packages`
const python = (version: string, tags: string[], kind: 'slim' | 'full' | 'alpine'): Recipe => ({
  tags,
  base: kind === 'alpine' ? 'alpine' : 'debian',
  days: 16,
  pieces: [kind === 'alpine' ? ALPINE : DEBIAN, ...(kind === 'full' ? ([['RUN /bin/sh -c set -ex; apt-get update; apt-…', 1040, 387.3]] satisfies Piece[]) : []), [`ENV PYTHON_VERSION=${version}`, 0, 0], ['RUN /bin/sh -c set -eux; savedAptMark="$(apt-…', kind === 'alpine' ? 46.4 : 55.7, kind === 'alpine' ? 17.2 : 15.9], ['CMD ["python3"]', 0, 0]],
  cmd: ['python3'],
  env: { LANG: 'C.UTF-8', PYTHON_VERSION: version },
  tools: ['python', 'python3', 'pip', ...(kind === 'full' ? ['curl', 'git', 'gcc'] : [])],
  files: { [`${sitePackages(version)}/pip/`]: '', [`${sitePackages(version)}/pip-25.3.dist-info/METADATA`]: 'Name: pip\nVersion: 25.3\n' },
})
const node = (tags: string[], kind: 'slim' | 'full' | 'alpine'): Recipe => ({
  tags,
  base: kind === 'alpine' ? 'alpine' : 'debian',
  days: 12,
  pieces: [kind === 'alpine' ? ALPINE : DEBIAN, ['RUN /bin/sh -c ARCH= && dpkgArch="$(dpkg --pr…', kind === 'full' ? 1082 : kind === 'slim' ? 156.4 : 161.4, kind === 'full' ? 380.2 : kind === 'slim' ? 51.2 : 55.2], ['ENTRYPOINT ["docker-entrypoint.sh"]', 0, 0], ['CMD ["node"]', 0, 0]],
  cmd: ['node'],
  entrypoint: ['docker-entrypoint.sh'],
  env: { NODE_VERSION: '24.12.0' },
  tools: ['node', 'npm', ...(kind === 'full' ? ['curl', 'git'] : [])],
  files: { '/etc/passwd': passwd(kind === 'alpine' ? 'alpine' : 'debian', 'node:x:1000:1000::/home/node:/bin/sh\n') },
})

const HUB: Record<string, Recipe[]> = {
  nginx: [nginx('1.30.0', ['1.30', '1.30.0', 'stable'], false, 20), nginx('1.30.0', ['1.30-alpine', '1.30.0-alpine', 'stable-alpine'], true, 20), nginx('1.31.0', ['latest', '1.31', 'mainline'], false, 9), nginx('1.31.0', ['alpine', '1.31-alpine'], true, 9)],
  postgres: [postgres(18, '18.7', ['18', '18.7'], false, 26), postgres(18, '18.7', ['18-alpine', '18.7-alpine'], true, 26), postgres(19, '19.0', ['latest', '19', '19.0'], false, 26), postgres(17, '17.12', ['17', '17.12'], false, 26), postgres(17, '17.12', ['17-alpine'], true, 26), postgres(16, '16.16', ['16', '16.16'], false, 26)],
  redis: [redis('8.2.3', ['8-alpine', 'alpine'], true), redis('8.2.3', ['latest', '8'], false)],
  python: [python('3.14.4', ['3.14-slim', '3.14.4-slim'], 'slim'), python('3.14.4', ['3.14', '3.14.4'], 'full'), python('3.14.4', ['3.14-alpine'], 'alpine'), python('3.15.3', ['3.15-slim', 'slim'], 'slim'), python('3.15.3', ['latest', '3', '3.15'], 'full'), python('3.13.18', ['3.13-slim'], 'slim'), python('3.13.18', ['3.13'], 'full')],
  node: [node(['24-slim'], 'slim'), node(['24-alpine'], 'alpine'), node(['latest', '24'], 'full')],
  alpine: [{ tags: ['3.22', 'latest'], base: 'alpine', days: 30, pieces: [ALPINE, ['CMD ["/bin/sh"]', 0, 0]], cmd: ['/bin/sh'] }],
  busybox: [{ tags: ['latest', '1.37'], base: 'alpine', days: 60, pieces: [['BusyBox 1.37.0 (glibc)', 4.5, 2.2], ['CMD ["sh"]', 0, 0]], cmd: ['sh'] }],
  ubuntu: [{ tags: ['24.04', 'noble', 'latest'], base: 'ubuntu', days: 24, pieces: [['/bin/sh -c #(nop) ADD file:3a1c… in /', 81, 30], ['CMD ["/bin/bash"]', 0, 0]], cmd: ['/bin/bash'] }],
  debian: [{ tags: ['13-slim', 'trixie-slim'], base: 'debian', days: 16, pieces: [DEBIAN, ['CMD ["bash"]', 0, 0]], cmd: ['bash'] }, { tags: ['13', 'trixie', 'latest'], base: 'debian', days: 16, pieces: [["# debian.sh --arch 'amd64' out/ 'trixie' '@17…", 120, 49.3], ['CMD ["bash"]', 0, 0]], cmd: ['bash'] }],
  'hello-world': [{ tags: ['latest', 'linux'], base: 'none', days: 210, pieces: [['COPY hello / # buildkit', 0.0164, 0.0095], ['CMD ["/hello"]', 0, 0]], cmd: ['/hello'], tools: ['hello'] }],
}

const PY = HUB.python![0]!
const under = (folder: string, files: Record<string, string>) => Object.fromEntries(Object.entries(files).map(([path, text]) => [`${folder}/${path}`, text]))
/** Поставленная библиотека Python: папка модуля и запись о версии. */
export const library = (site: string, name: string, version: string, module = name) => ({ [`${site}/${module}/`]: '', [`${site}/${name}-${version}.dist-info/METADATA`]: `Name: ${name}\nVersion: ${version}\n` })

/** Образы магазина лежат на своём складе. Версии 1.5.0 там ещё нет: её собирают. */
function shopRecipe(part: string, version: string): Recipe | null {
  if (version !== SHOP.versions.now && version !== SHOP.versions.old) return null
  const days = version === SHOP.versions.now ? 12 : 41
  if (part === 'web') {
    const base = HUB.nginx![1]!
    return { ...base, tags: [version], days, expose: [80, 443], pieces: [...base.pieces, ['COPY nginx.conf /etc/nginx/conf.d/default.con…', 0.0007, 0.0004], ['COPY html /usr/share/nginx/html # buildkit', 0.0113, 0.0043], ['EXPOSE map[443/tcp:{} 80/tcp:{}]', 0, 0]], files: { ...base.files, '/etc/nginx/conf.d/default.conf': WEB_CONF, '/usr/share/nginx/html/index.html': INDEX_HTML, '/usr/share/nginx/html/shop.js': 'fetch("/api/products").then((r) => r.json()).then(show)\n' } }
  }
  if (part !== 'api' && part !== 'worker') return null
  const main = part === 'api' ? 'app.py' : 'worker.py'
  const site = sitePackages(PY.env!.PYTHON_VERSION!)
  return {
    ...PY,
    tags: [version],
    days,
    pieces: [...PY.pieces, ['WORKDIR /app', 0.0041, 0.0001], ['COPY requirements.txt . # buildkit', 0.0041, 0.0002], ['RUN /bin/sh -c pip install --no-cache-dir -r…', 22.2, 11.5], ['COPY . . # buildkit', 0.0205, 0.0028], ['ENV HOST=0.0.0.0 PORT=8080', 0, 0], ['EXPOSE map[8080/tcp:{}]', 0, 0], ['USER 10001', 0, 0], [`CMD ["python" "${main}"]`, 0, 0]],
    cmd: ['python', main],
    env: { ...PY.env, ...(part === 'api' && { HOST: '0.0.0.0', PORT: '8080' }) },
    user: '10001',
    workdir: '/app',
    expose: part === 'api' ? [8080] : [],
    files: { ...PY.files, ...library(site, 'psycopg', '3.2.10'), ...library(site, 'redis', '6.4.0'), ...under('/app', { ...SHOP_PACKAGE, [main]: part === 'api' ? APP_PY(version) : WORKER_PY(version), 'requirements.txt': REQUIREMENTS }) },
  }
}

function bake(repo: string, recipe: Recipe): Image {
  let chain = ''
  const layers: Layer[] = recipe.pieces.map(([step, size, packed]) => {
    chain = hex(`${chain}${step}${size}`)
    return { id: chain, step, size: Math.round(size * MB), packed: Math.round(packed * MB), created: START - recipe.days * DAY }
  })
  const { base, cmd = [], entrypoint = [], env = {}, user = '', workdir = '/', expose = [], tools = [], volumes = [], files = {} } = recipe
  const system: Record<string, string> = base === 'none' ? {} : { '/etc/os-release': SYSTEM[base], '/etc/passwd': passwd(base) }
  return { id: hex(`образ ${repo}:${recipe.tags[0]} ${chain}`), tags: [], created: START - recipe.days * DAY, layers, cmd, entrypoint, env: { PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', ...env }, user, workdir, expose, files: { ...system, ...files }, base, tools, volumes, health: null }
}

/** Образы, которые на Docker Hub есть, а здесь нет: врать, что их не существует, нельзя. */
const ELSEWHERE = ['mysql', 'mariadb', 'mongo', 'rabbitmq', 'httpd', 'caddy', 'traefik', 'golang', 'php', 'ruby', 'wordpress', 'memcached', 'eclipse-temurin', 'maven', 'gradle', 'registry', 'adminer', 'haproxy', 'fedora', 'rust', 'nextcloud', 'elasticsearch', 'tomcat', 'influxdb', 'telegraf', 'vault', 'docker']

/** Найти образ в реестре. Строка - ответ самого Docker, note - предел тренажёра. */
export function remoteImage(ref: string): Image | string | { note: string } {
  const [repo, tag] = splitRef(ref)
  const missing = `failed to resolve reference "${longRef(ref)}": ${longRef(ref)}: not found`
  const shop = new RegExp(`^${SHOP.registry.replaceAll('.', '\\.')}/(\\w+)$`).exec(repo)
  if (shop) {
    const recipe = shopRecipe(shop[1]!, tag)
    return recipe ? { ...bake(repo, recipe), tags: [fullRef(ref)] } : missing
  }
  const recipes = HUB[repo]
  if (!recipes) {
    if (ELSEWHERE.includes(repo) || repo.includes('/')) return { note: `образа ${repo} здесь нет. Есть ${Object.keys(HUB).join(', ')} и образы магазина` }
    return `pull access denied for ${repo}, repository does not exist or may require 'docker login'`
  }
  const recipe = recipes.find((item) => item.tags.includes(tag))
  if (recipe) return { ...bake(repo, recipe), tags: [fullRef(ref)] }
  const newest = Math.max(...recipes.flatMap((item) => item.tags).map((name) => Number.parseInt(name, 10) || 0))
  // Настоящие теги, которых в учебном реестре просто нет: 1.27, 3.12-slim.
  if (/^\d+(\.\d+)*(-[a-z\d]+)*$/.test(tag) && Number.parseInt(tag, 10) <= newest) return { note: `тега ${tag} здесь нет. Есть ${recipes.map((item) => item.tags[0]).join(', ')}` }
  return missing
}
