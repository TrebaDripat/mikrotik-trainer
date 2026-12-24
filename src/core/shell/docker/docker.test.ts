import { describe, expect, it } from 'vitest'
import { plain } from '@/shared/bench/ansi'
import { catalogOpens, orderSaves, pageOpens, patchFile, runLine, saveText, shopServer, visit, type Machine } from '..'
import { composeUp, dockerServer, shopCompose, shopFolder } from './server'
import { dumpBase } from './db'
import { composeYaml, dotEnv } from './shop-files'

/** Набрать строки подряд, вернуть сервер и последний ответ. */
function type(m: Machine, ...lines: string[]) {
  let state = m
  let out = ''
  let code = 0
  for (const line of lines) ({ state, out, code } = runLine(state, line))
  return { m: state, out: plain(out), code }
}
const server = dockerServer()
const folder: Machine = { ...shopFolder(server), cwd: '/opt/shop' }
const BUILD = 'docker build -t api:1 .'
const steps = (out: string) => out.split('\n').flatMap((line) => /=> (CACHED |ERROR )?\[(?:[\w-]+ )?\d+\/\d+\] (\w+)/.exec(line)?.slice(1, 3).map((part) => part ?? '').join('') ?? [])
const box = (m: Machine, name: string) => m.docker!.containers.find((item) => item.name === name)!

describe('сборка и кэш', () => {
  const built = type(folder, BUILD)
  it('вторая сборка целиком из кэша, touch его не ломает', () => {
    expect(steps(built.out)).toEqual(['FROM', 'WORKDIR', 'COPY', 'RUN', 'COPY'])
    expect(steps(type(built.m, 'touch app.py requirements.txt', BUILD).out)).toEqual(['FROM', 'CACHED WORKDIR', 'CACHED COPY', 'CACHED RUN', 'CACHED COPY'])
  })
  it('правка кода не трогает библиотеки, правка списка библиотек пересобирает всё ниже', () => {
    expect(steps(type(built.m, "sed -i 's/1.4.2/1.5.0/' app.py", BUILD).out)).toEqual(['FROM', 'CACHED WORKDIR', 'CACHED COPY', 'CACHED RUN', 'COPY'])
    expect(steps(type(built.m, "echo 'qrcode==8.2' >> requirements.txt", BUILD).out)).toEqual(['FROM', 'CACHED WORKDIR', 'COPY', 'RUN', 'COPY'])
    expect(steps(type(built.m, 'chmod 600 requirements.txt', BUILD).out)).toEqual(['FROM', 'CACHED WORKDIR', 'COPY', 'RUN', 'COPY'])
  })
  it('новая переменная ломает кэш у RUN, но не у COPY над ним', () => {
    const more = patchFile(folder, '/opt/shop/Dockerfile', (body) => body.replace('WORKDIR /app', 'WORKDIR /app\nARG MODE=prod'))
    const first = type(more, BUILD).m
    expect(steps(type(first, 'docker build --build-arg MODE=test -t api:1 .').out)).toEqual(['FROM', 'CACHED WORKDIR', 'CACHED COPY', 'RUN', 'COPY'])
    expect(steps(type(first, 'docker build --no-cache -t api:1 .').out)).toEqual(['FROM', 'WORKDIR', 'COPY', 'RUN', 'COPY'])
  })
  it('в образ едет только результат последнего этапа, а .dockerignore не пускает пароли', () => {
    const files = { 'package.json': '{}\n', 'package-lock.json': '{}\n', 'Dockerfile.web': 'FROM node:24-slim AS build\nWORKDIR /src\nCOPY package.json package-lock.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\nFROM alpine:3.22 AS unused\nRUN echo лишний\nFROM nginx:1.30-alpine\nCOPY --from=build /src/dist /usr/share/nginx/html\n' }
    const { m, out } = type({ ...shopFolder(server, { files }), cwd: '/opt/shop' }, 'docker build -f Dockerfile.web -t web:1 .')
    expect(out).toContain('[build 4/6] RUN npm ci')
    expect(out).toContain('[stage-2 2/2] COPY --from=build')
    expect(out).not.toContain('unused')
    const inside = m.docker!.images.find((image) => image.tags.includes('web:1'))!.files
    expect(inside['/usr/share/nginx/html/index.html']).toContain('Кружки')
    expect(Object.keys(inside).some((path) => /node_modules|package/.test(path))).toBe(false)
    expect(Object.keys(built.m.docker!.images[0]!.files).filter((path) => path.startsWith('/app')).some((path) => path.endsWith('.env'))).toBe(false)
  })
  it('ошибка показывает строку файла и её слова', () => {
    const broken = (from: string, to: string) => type(patchFile(folder, '/opt/shop/Dockerfile', (body) => body.replace(from, to)), BUILD)
    expect(broken('COPY requirements.txt', 'COPY requirement.txt').out).toMatch(/ {3}3 \| >>> COPY requirement\.txt \.[\s\S]*"\/requirement\.txt": not found/)
    expect(broken('RUN pip', 'RUNN pip').out).toContain('dockerfile parse error on line 4: unknown instruction: RUNN (did you mean RUN?)')
    expect(broken('RUN pip', 'RUN pipp')).toMatchObject({ code: 1, out: expect.stringContaining('process "/bin/sh -c pipp install --no-cache-dir -r requirements.txt" did not complete successfully: exit code: 127') })
    expect(broken('python:3.14-slim', 'python:9.9').out).toContain('docker.io/library/python:9.9: not found')
    expect(type(folder, 'docker build -t api:1').out).toContain("'docker buildx build' requires 1 argument")
  })
})

describe('порты', () => {
  const web = type(server, 'docker run -d --name web -p 8080:80 nginx:1.30').m
  it('проброшенный порт виден снаружи мимо ufw, а в ss его держит docker-proxy', () => {
    expect(visit(web, { scheme: 'http', port: 8080 })).toMatchObject({ status: 200, server: 'nginx/1.30.0' })
    expect(type(web, 'sudo ss -tlnp').out).toMatch(/0\.0\.0\.0:8080.*docker-proxy/)
    expect(type(web, 'docker stop web', 'sudo ss -tlnp').out).not.toContain('8080')
  })
  it('127.0.0.1 слева открывает порт только самому серверу', () => {
    const { m } = type(server, 'docker run -d --name web -p 127.0.0.1:8080:80 nginx:1.30')
    expect(visit(m, { scheme: 'http', port: 8080 }).failure).toBe('timeout')
    expect(type(m, 'curl -s http://localhost:8080').out).toContain('Welcome to nginx!')
  })
  it('занятый порт: контейнером и программой сервера - разные ответы, контейнер остаётся Created', () => {
    const twice = type(web, 'docker run -d --name two -p 8080:80 nginx:1.30')
    expect(twice).toMatchObject({ code: 125, out: expect.stringContaining('Bind for 0.0.0.0:8080 failed: port is already allocated') })
    expect(type(twice.m, 'docker ps -a').out).toMatch(/Created .*two/)
    expect(type(twice.m, 'docker run -d --name two -p 8082:80 nginx:1.30').out).toContain('The container name "/two" is already in use')
    const busy: Machine = { ...shopServer(), users: server.users, packages: { ...shopServer().packages, 'docker.io': '29' }, docker: server.docker, disk: { ...shopServer().disk, '/run/docker.sock': server.disk['/run/docker.sock']! }, units: { ...shopServer().units, 'docker.service': server.units['docker.service']! } }
    expect(type(busy, 'docker run -d --name web -p 80:80 nginx:1.30').out).toContain('failed to bind host port 0.0.0.0:80/tcp: address already in use')
  })
  it('программа внутри слушает только 127.0.0.1 - соединение обрывается', () => {
    const { m } = type(type(folder, BUILD).m, 'docker run -d --name api -p 8080:8080 --env-file .env -e HOST=127.0.0.1 api:1')
    expect(visit(m, { scheme: 'http', port: 8080, from: 'inside', path: '/api/version' }).failure).toBe('reset')
  })
})

describe('сеть контейнеров', () => {
  const db = '--name db -e POSTGRES_PASSWORD=x postgres:18'
  it('по именам видны только соседи по своей сети', () => {
    const plainNet = type(server, `docker run -d ${db}`, 'docker run -d --name a redis:8-alpine', 'docker exec a ping -c 1 db')
    expect(plainNet).toMatchObject({ code: 1, out: "ping: bad address 'db'\n" })
    const own = type(server, 'docker network create shop', `docker run -d --network shop ${db}`, 'docker run -d --network shop --name a redis:8-alpine', 'docker exec a ping -c 1 db')
    expect(own.out).toContain('1 packets transmitted, 1 packets received')
    expect(type(plainNet.m, 'docker network create shop', 'docker network connect shop a', 'docker network connect shop db', 'docker exec a ping -c 1 db').code).toBe(0)
  })
  it('localhost внутри контейнера - это он сам', () => {
    const local = composeUp(shopFolder(server, { env: dotEnv('localhost') }))
    expect([pageOpens(local), catalogOpens(local)]).toEqual([true, false])
    expect(box(visit(local, { path: '/api/products' }).m, 'shop-api-1').log.at(-1)!.text).toContain('connection to server at "127.0.0.1", port 5432 failed: Connection refused')
  })
})

describe('данные', () => {
  const count = (m: Machine, name = 'db') => type(m, `docker exec ${name} psql -U postgres -t -c 'SELECT count(*) FROM orders;'`).out.trim()
  const start = (more: string) => `docker run -d --name db -e POSTGRES_PASSWORD=x ${more} postgres:18`
  const add = "docker exec db psql -U postgres -c 'INSERT INTO orders VALUES (1);'"
  it('том с именем переживает контейнер, без него данные остаются ни с чем', () => {
    const kept = type(server, start('-v data:/var/lib/postgresql'), 'sleep 3', add, 'docker rm -f db', start('-v data:/var/lib/postgresql'), 'sleep 3').m
    expect(count(kept)).toBe('1')
    const lost = type(server, start(''), 'sleep 3', add, 'docker rm -f db', start(''), 'sleep 3').m
    expect(count(lost)).toBe('0')
    expect(lost.docker!.volumes).toHaveLength(2)
  })
  it('копию возвращают через ввод или файлом; без -i команда ввода не видит', () => {
    const { state } = saveText(type(server, start(''), 'sleep 3').m, '/home/deploy/copy.sql', dumpBase(30, server.now))
    expect(count(type(state, 'docker exec db psql -U postgres < copy.sql').m)).toBe('0')
    expect(type(state, 'docker exec -i db psql -U postgres < copy.sql').out).toContain('COPY 30')
    expect(count(type(state, 'docker cp copy.sql db:/tmp/', 'docker exec db psql -U postgres -f /tmp/copy.sql').m)).toBe('30')
    expect(type(state, 'docker exec -i db psql -U postgres < copy.sql', 'docker exec db pg_dump -U postgres > again.sql', 'grep -c 2027 again.sql').out).toBe('30\n')
  })
  it('PostgreSQL 18 не работает с томом на старом месте и без пароля', () => {
    expect(type(server, start('-v data:/var/lib/postgresql/data'), 'docker logs db').out).toContain('Error: in 18+, these Docker images are configured to store database data in a')
    expect(type(server, 'docker run -d --name db postgres:18', 'docker logs db').out).toContain('superuser password is not specified')
  })
  it('правка внутри контейнера исчезает вместе с ним, а stop и start её берегут', () => {
    const { m } = type(server, 'docker run -d --name web -p 8080:80 nginx:1.30', "docker exec web sh -c 'echo новая > /usr/share/nginx/html/index.html'", 'docker stop web', 'docker start web')
    expect(visit(m, { scheme: 'http', port: 8080 }).body).toBe('новая\n')
    expect(visit(type(m, 'docker rm -f web', 'docker run -d --name web -p 8080:80 nginx:1.30').m, { scheme: 'http', port: 8080 }).body).toContain('Welcome')
  })
  it('папка сервера закрывает собой то, что было в образе, а :ro не даёт в неё писать', () => {
    const { m } = type(server, 'mkdir site', 'echo своя > site/index.html', 'docker run -d --name web -p 8080:80 -v ./site:/usr/share/nginx/html:ro nginx:1.30')
    expect(visit(m, { scheme: 'http', port: 8080 }).body).toBe('своя\n')
    expect(type(m, "docker exec web sh -c 'echo x > /usr/share/nginx/html/index.html'").out).toContain('Read-only file system')
  })
})

describe('compose', () => {
  const up = shopCompose({ up: true })
  const at = (m: Machine): Machine => ({ ...m, cwd: '/opt/shop' })
  it('магазин работает целиком, api стартует после здоровой базы', () => {
    expect([pageOpens(up), catalogOpens(up), orderSaves(up)]).toEqual([true, true, true])
    expect(box(up, 'shop-api-1').started - box(up, 'shop-db-1').started).toBeGreaterThan(5000)
    expect(visit(up, { path: '/api/orders', method: 'POST' }).hops.map((hop) => hop.node)).toEqual(['nginx', 'api', 'db'])
  })
  it('down бережёт том, down -v стирает', () => {
    const orders = (m: Machine) => visit(m, { path: '/api/orders' }).body
    expect(orders(type(at(up), 'docker compose down', 'docker compose up -d').m)).toBe('{"count":2048}')
    expect(orders(type(at(up), 'docker compose down -v', 'docker compose up -d').m)).toBe('{"count":0}')
  })
  it('база не поднялась - api остаётся Created и до запуска не доходит', () => {
    const { m, out, code } = type(patchFile(at(shopCompose()), '/opt/shop/.env', (body) => body.replace(/DB_PASSWORD=.*/, 'DB_PASSWORD=')), 'docker compose up -d')
    expect(code).toBe(1)
    expect(out).toContain('dependency failed to start: container shop-db-1 is unhealthy')
    expect(box(m, 'shop-api-1').state).toBe('created')
  })
  it('новые переменные подхватывает up, а не restart', () => {
    const local = at(composeUp(shopFolder(server, { env: dotEnv('localhost') })))
    const fixed = type(local, "sed -i 's/@localhost/@db/' .env", 'docker compose restart').m
    expect(catalogOpens(fixed)).toBe(false)
    const { m, out } = type(fixed, 'docker compose up -d')
    expect(catalogOpens(m)).toBe(true)
    expect(out).toMatch(/shop-cache-1 +Running/)
  })
  it('ошибки файла: строка, том без объявления, старое поле version', () => {
    const write = (text: string) => type(saveText(at(shopCompose()), '/opt/shop/compose.yaml', text).state, 'docker compose config -q')
    expect(write(composeYaml().replace('\nvolumes:\n  db-data:\n', '')).out).toBe('service "db" refers to undefined volume db-data: invalid compose project\n')
    expect(write('services:\n  web:\n    image: nginx\n     ports:\n').out).toContain('failed to parse /opt/shop/compose.yaml: yaml: line 4:')
    expect(write('services:\n\tweb: {}\n').out).toContain('yaml: line 2: found character that cannot start any token')
    expect(write(`version: "3"\n${composeYaml()}`)).toMatchObject({ code: 0, out: expect.stringContaining('the attribute `version` is obsolete') })
    expect(type(shopCompose(), 'docker compose up -d')).toMatchObject({ code: 14, out: 'no configuration file provided: not found\n' })
  })
})

describe('жизнь контейнера', () => {
  const image = type(folder, BUILD).m
  it('падает по кругу с restart и один раз без него', () => {
    const { m } = type(image, 'docker run -d --name once api:1', 'docker run -d --name loop --restart unless-stopped api:1', 'sleep 20', 'docker ps -a')
    expect([box(m, 'once').state, box(m, 'loop').state]).toEqual(['exited', 'restarting'])
    expect(box(m, 'loop').restarts).toBeGreaterThan(4)
    expect(type(m, 'docker exec loop ls').out).toContain('is restarting, wait until the container is running')
  })
  it('на вежливую просьбу nginx выходит с 0, а простой Python ждёт десять секунд и получает 137', () => {
    const { m, out } = type(image, 'docker run -d --name web nginx:1.30', 'docker run -d --name api --env-file .env api:1', 'docker stop web api', 'docker ps -a')
    expect([box(m, 'web').exitCode, box(m, 'api').exitCode]).toEqual([0, 137])
    expect(out).toContain('Exited (137)')
  })
  it('не хватило памяти: код 137 и пометка OOMKilled', () => {
    expect(type(image, 'docker run -d --name api -m 64m --env-file .env api:1', "docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}}' api").out).toBe('137 true\n')
  })
  it('Docker перезапустили: возвращаются те, кому велено, и ошибки связи с ним настоящие', () => {
    const { m } = type(server, 'docker run -d --name stay --restart unless-stopped nginx:1.30', 'docker run -d --name gone nginx:1.30', 'sudo systemctl restart docker', 'docker ps -a')
    expect([box(m, 'stay').state, box(m, 'gone').state]).toEqual(['running', 'exited'])
    expect(type(m, 'sudo systemctl stop docker.socket docker.service', 'docker ps').out).toContain('Is the docker daemon running?')
    const outsider: Machine = { ...server, users: { ...server.users, deploy: { ...server.users.deploy!, groups: ['deploy', 'sudo'] } } }
    expect(type(outsider, 'docker ps').out).toBe('permission denied while trying to connect to the docker API at unix:///var/run/docker.sock\n')
    expect(type(outsider, 'sudo docker ps').code).toBe(0)
  })
  it('в трубу идёт только обычный вывод: ошибки проходят мимо grep, пока не добавишь 2>&1', () => {
    const { m } = type(image, 'docker run -d --name api api:1')
    expect(type(m, 'docker logs api 2>/dev/null | grep KeyError').code).toBe(1)
    expect(type(m, 'docker logs api 2>&1 | grep KeyError').out).toBe("KeyError: 'DATABASE_URL'\n")
  })
  it('ходовые мелочи: удалить всё разом, скопировать файл, увидеть том на диске, справка', () => {
    expect(type(server, 'docker run -d nginx:1.30', 'docker run -d redis:8-alpine', 'docker rm -f $(docker ps -aq)', 'docker ps -aq').out).toBe('')
    const { m, out } = type(server, 'docker run -d --name web nginx:1.30', 'docker cp web:/etc/nginx/conf.d/default.conf .', 'grep listen default.conf')
    expect(out).toContain('listen       80;')
    expect(type(m, "sed -i 's/80;/81;/' default.conf", 'docker cp default.conf web:/etc/nginx/conf.d/default.conf', 'docker exec web nginx -t', 'docker exec web nginx -s reload', 'docker exec web curl -s http://localhost:81').out).toContain('Welcome to nginx!')
    expect(type(m, 'docker network create shop', 'docker network connect shop web', 'docker exec web cat /etc/resolv.conf').out).toContain('nameserver 127.0.0.11')
    expect(type(server, 'docker run --rm nginx:1.30 nginx').out).toMatch(/docker-entrypoint[\s\S]*start worker process 29/)
    expect(type(server, 'docker volume create data', 'sudo ls /var/lib/docker/volumes').out).toBe('data\n')
    expect(type(server, 'docker run --help').out).toContain('Usage:  docker run [OPTIONS] IMAGE [COMMAND] [ARG...]')
    expect(type(server, 'docker compose up --help').out).toContain('--build')
    expect(type(server, 'docker foo').out).toContain('docker: unknown command: docker foo')
  })
  it('после перезагрузки сервера магазин встаёт сам', () => {
    const { m } = type(shopCompose({ up: true }), 'sudo reboot', 'sleep 30')
    expect([pageOpens(m), catalogOpens(m), orderSaves(m), m.orders]).toEqual([true, true, true, 2048])
  })
  it('состояние переживает JSON', () => {
    const { m } = type(image, 'docker run -d --name api -p 8080:8080 --env-file .env api:1')
    expect(JSON.parse(JSON.stringify(m))).toEqual(m)
  })
})
