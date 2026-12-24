import { describe, expect, it } from 'vitest'
import { plain } from '@/shared/bench/ansi'
import { bareServer, catalogOpens, certText, certUntil, childrenOf, MANUALS, nextRuns, orderSaves, pageOpens, passTime, patchFile, reloadUnit, restartUnit, runLine, saveText, shopServer, START, stopUnit, text, textOf, visit, withFiles, type Machine } from '.'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const CERT = '/etc/letsencrypt/live/shop.example/fullchain.pem'

/** Набрать строки подряд, вернуть сервер и последний ответ. */
function type(m: Machine, ...lines: string[]) {
  let [state, out, code] = [m, '', 0]
  for (const line of lines) {
    const result = runLine(state, line)
    ;[state, out, code] = [result.state, plain(result.out), result.code]
  }
  return { m: state, out, code }
}
const shop = shopServer()
const bare = bareServer()
const journal = (m: Machine, unit: string) => m.journal.filter((line) => line.unit === `${unit}.service`).map((line) => `${line.who.replace(/\d+/, 'N')}: ${line.text}`)

describe('пакеты', () => {
  it('без sudo и с опечаткой отказывает словами apt', () => {
    expect(type(bare, 'apt install nginx')).toMatchObject({ code: 100, out: 'E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)\nE: Unable to acquire the dpkg frontend lock (/var/lib/dpkg/lock-frontend), are you root?\n' })
    expect(type(bare, 'sudo apt install nginxx').out).toMatch(/\nE: Unable to locate package nginxx\n$/)
    expect(type(bare, 'sudo apt install vim').out).toContain('тренажёр:')
  })

  it('nginx после установки уже работает и поднимется после перезагрузки', () => {
    const { m } = type(bare, 'sudo apt install -y nginx')
    expect(m.units['nginx.service']).toMatchObject({ active: 'active', enabled: true })
    expect(type(m, 'curl -s http://localhost').out).toContain('Welcome to nginx!')
    expect(type(m, 'dpkg -l nginx').out).toMatch(/^ii {2}nginx +1\.24\.0-2ubuntu7 +amd64 /m)
    expect(type(m, 'sudo apt remove nginx', 'curl http://localhost')).toMatchObject({ code: 7 })
  })

  it('занятый порт 80 не даёт nginx запуститься сразу после установки', () => {
    const { m, out } = type(bare, 'sudo nohup python3 -m http.server 80 &', 'sudo apt install -y nginx')
    expect(out).toContain('Not attempting to start NGINX, port 80 is already in use.')
    expect(m.units['nginx.service']?.active).not.toBe('active')
  })

  it('docker.io приносит пустой Docker, а tree и dig - свои команды', () => {
    const { m } = type(bare, 'sudo apt install -y docker.io')
    expect(m.docker?.containers).toEqual([])
    expect(m.units['docker.service']).toMatchObject({ active: 'active', enabled: true })
    // Без группы docker сервер не пускает, и после перезагрузки всё поднимается само.
    expect(type(m, 'docker ps')).toMatchObject({ code: 1 })
    expect(type(m, 'sudo usermod -aG docker deploy', 'docker ps')).toMatchObject({ code: 0 })
    expect(type(m, 'sudo reboot', 'sudo docker ps')).toMatchObject({ code: 0 })
    expect(type(bare, 'dig shop.example').out).toContain('sudo apt install bind9-dnsutils')
    expect(type(bare, 'sudo apt install -y bind9-dnsutils tree', 'dig +short shop.example').out).toBe('203.0.113.80\n')
  })
})

describe('расписание', () => {
  const day = (at: number) => new Date(at).toISOString().slice(5, 16)

  it('читает пять полей: звёздочка, число, список, диапазон, шаг', () => {
    expect(nextRuns('0 3 * * *', START, 2).map(day)).toEqual(['03-17T03:00', '03-18T03:00'])
    expect(nextRuns('*/30 9-10 * * 1-5', START, 3).map(day)).toEqual(['03-16T10:30', '03-17T09:00', '03-17T09:30'])
    expect(nextRuns('5,50 12 1 */6 *', START, 2).map(day)).toEqual(['07-01T12:05', '07-01T12:50'])
    expect(nextRuns('@daily', START, 1).map(day)).toEqual(['03-17T00:00'])
    // Число и день недели вместе значат «или то, или другое»: 20 марта - суббота, 22 - понедельник.
    expect(nextRuns('0 0 20 * 1', START, 2).map(day)).toEqual(['03-20T00:00', '03-22T00:00'])
    for (const wrong of ['0 25 * * *', '61 * * * *', '0 3 * *', '5/15 * * * *', 'backup.sh', '0 0 30 2 *']) expect(nextRuns(wrong, START, 1)).toEqual([])
  })

  it('crontab проверяет строки и не берёт расписание с ошибкой', () => {
    expect(type(shop, 'crontab -l')).toMatchObject({ out: 'no crontab for deploy\n', code: 1 })
    const wrong = type(shop, "echo '0 25 * * * x' | crontab -")
    expect(wrong).toMatchObject({ out: '"-":1: bad hour\nerrors in crontab file, can\'t install.\n', code: 1 })
    expect(wrong.m.crontabs).toEqual({})
    const edit = runLine(shop, 'crontab -e').edit!
    // Под этим же путём готовое расписание лежит в задании night-backup: иначе редактор его не предложит.
    expect(edit.path).toBe('/tmp/crontab.deploy/crontab')
    const saved = saveText(shop, edit.path, '0 3 * * * date', edit.as)
    expect(saved.out).toBe('crontab: installing new crontab\n')
    expect(type(saved.state, 'crontab -l').out).toBe('0 3 * * * date\n')
    expect(type(saved.state, 'crontab -r', 'crontab -l').code).toBe(1)
  })

  it('окружение у заданий бедное: ни export, ни папки, где стоял ученик', () => {
    const before = type(shop, 'export TOKEN=1', 'cd /etc', "echo '0 3 * * * env > /tmp/env; pwd >> /tmp/env' | crontab -").m
    const { m, runs } = passTime(before, before.now + DAY)
    const env = textOf(m, '/tmp/env')
    expect(env).toContain('SHELL=/bin/sh\n')
    expect(env).toMatch(/\/home\/deploy\n$/)
    expect(env).not.toMatch(/TOKEN|^USER=/m)
    expect(runs.filter((run) => run.who === 'deploy')).toHaveLength(1)
    expect([m.cwd, m.vars.TOKEN, m.user]).toEqual(['/etc', '1', 'deploy'])
    expect(new Date(m.disk['/tmp/env']!.mtime).toISOString()).toContain('T03:00:01')
  })

  it('журнал говорит только о запуске, а вывод без стрелки теряется', () => {
    const lost = passTime(type(shop, "echo '0 3 * * * backup.sh' | crontab -").m, shop.now + DAY)
    expect(journal(lost.m, 'cron').slice(-2)).toEqual(['CRON[N]: (deploy) CMD (backup.sh)', 'CRON[N]: (CRON) info (No MTA installed, discarding output)'])
    expect(lost.runs.find((run) => run.who === 'deploy')).toMatchObject({ code: 127, lost: '/bin/sh: 1: backup.sh: not found\n' })
    const kept = passTime(type(shop, "echo '0 3 * * * backup.sh > /tmp/log 2>&1' | crontab -").m, shop.now + DAY).m
    expect(textOf(kept, '/tmp/log')).toBe('/bin/sh: 1: backup.sh: not found\n')
    expect(journal(kept, 'cron').at(-1)).toContain('CMD')
  })

  it('голый процент обрывает команду, остановленный cron не запускает ничего', () => {
    const cut = passTime(type(shop, "echo '0 3 * * * echo $(date +%F) > /tmp/day' | crontab -").m, shop.now + DAY)
    expect(cut.runs.find((run) => run.who === 'deploy')?.lost).toBe('/bin/sh: 1: Syntax error: end of file unexpected (expecting ")")\n')
    const whole = type(shop, "echo '0 3 * * * echo $(date +\\%F) > /tmp/day' | crontab -").m
    expect(textOf(passTime(whole, shop.now + DAY).m, '/tmp/day')).toBe('2027-03-17\n')
    expect(textOf(passTime(stopUnit(whole, 'cron').m, shop.now + DAY).m, '/tmp/day')).toBe('')
  })

  it('night доводит до шести утра, таймер systemd срабатывает по дороге', () => {
    const files = withFiles(shop, {
      '/etc/systemd/system/copy.timer': '[Timer]\nOnCalendar=*-*-* 04:30:00\n[Install]\nWantedBy=timers.target\n',
      '/etc/systemd/system/copy.service': '[Service]\nType=oneshot\nExecStart=/usr/bin/touch /tmp/done\n',
    })
    const { m, out } = type(files, 'sudo systemctl enable --now copy.timer', 'night')
    expect(new Date(m.now).toISOString()).toBe('2027-03-17T06:00:00.000Z')
    expect(out).toContain('04:30  copy.timer: copy.service')
    expect(journal(m, 'copy')).toContain('systemd[N]: Finished copy.service - copy.service.')
    expect(type(files, 'night').m.disk['/tmp/done']).toBeUndefined()
    // Ночь внутри ночи и скрипт, который зовёт сам себя, приложение не роняют.
    expect(type(shop, "echo '* * * * * night' | crontab -", 'night').out).toContain('на часах 06:00')
    expect(type(shop, "printf '#!/bin/bash\\nnohup ./a.sh\\n' > a.sh", 'chmod +x a.sh', './a.sh').m.disk['/home/deploy/a.sh']).toBeDefined()
  })
})

describe('сеть и экран', () => {
  it('имена берёт из /etc/hosts и DNS, чужих не выдумывает', () => {
    expect(type(shop, 'dig +short nohost.example')).toMatchObject({ out: '', code: 0 })
    expect(type(shop, 'host nohost.example')).toMatchObject({ out: 'Host nohost.example not found: 3(NXDOMAIN)\n', code: 1 })
    expect(type(shop, 'ping -c 1 nohost.invalid')).toMatchObject({ out: 'ping: nohost.invalid: Name or service not known\n', code: 2 })
    expect(type(shop, 'ping -c 1 8.8.8.8').out).toContain('тренажёр:')
    expect(type(shop, 'echo "127.0.0.1 db" | sudo tee -a /etc/hosts', 'nc -zv db 5432').out).toBe('Connection to db (127.0.0.1) 5432 port [tcp/postgresql] succeeded!\n')
  })

  it('порт на 127.0.0.1 с другого адреса не открыт', () => {
    expect(type(shop, 'nc -zv 127.0.0.1 5999').out).toBe('nc: connect to 127.0.0.1 port 5999 (tcp) failed: Connection refused\n')
    expect(type(shop, 'nc -zv 127.0.0.1 8080').code).toBe(0)
    expect(type(shop, 'nc -zv 10.0.0.11 8080').code).toBe(1)
    expect(type(shop, 'curl http://10.0.0.11:8080/api/health').code).toBe(7)
    expect(type(shop, 'ip -br a').out).toMatch(/^eth0 {13}UP {13}10\.0\.0\.11\/24 $/m)
  })

  it('закрытый в ufw порт для покупателя молчит', () => {
    expect(type(shop, 'ufw status')).toMatchObject({ out: 'ERROR: You need to be root to run this script\n', code: 1 })
    const { m } = type(shop, 'sudo ufw deny 443/tcp')
    expect(visit(m).failure).toBe('timeout')
    expect(type(m, 'sudo ufw status').out).toMatch(/^443\/tcp {20}DENY {8}Anywhere {18}$/m)
    expect(pageOpens(type(m, "sudo ufw allow 'Nginx Full'").m)).toBe(true)
    expect(type(shop, 'sudo ufw delete allow OpenSSH', 'sudo ufw enable').out).toContain('тренажёр: порт 22 не открыт')
  })

  it('wget кладёт страницу в файл и не затирает прежний', () => {
    const { m } = type(shop, 'wget -q https://shop.example', 'wget -q https://shop.example')
    expect(childrenOf(m.disk, '/home/deploy')).toEqual(expect.arrayContaining(['index.html', 'index.html.1']))
    expect(type(shop, 'wget -qO- http://127.0.0.1:8080/api/health').out).toContain('"status":"ok"')
    expect(type(shop, 'wget http://localhost:9999').code).toBe(4)
  })
})

describe('сертификаты и ключи', () => {
  const late = reloadUnit(patchFile(shop, CERT, () => certText(START - 91 * DAY, START - DAY)), 'nginx').m

  it('продлевает, только когда осталась треть срока; nginx узнаёт после reload', () => {
    expect(type(shop, 'sudo certbot renew').out).toContain('Certificate not yet due for renewal')
    expect(type(late, 'sudo certbot certificates').out).toContain('INVALID: EXPIRED')
    const { m } = type(late, 'sudo certbot renew')
    expect(certUntil(m, CERT)).toBeGreaterThan(START + 60 * DAY)
    expect(pageOpens(m)).toBe(false)
    // На диске уже новый, а сервер всё ещё показывает старый.
    const ask = 'echo | openssl s_client -connect shop.example:443 2>/dev/null | openssl x509 -noout -enddate'
    expect(type(m, ask).out).toBe('notAfter=Mar 15 10:15:00 2027 GMT\n')
    expect(type(m, 'sudo openssl x509 -noout -enddate -in ' + CERT).out).toMatch(/^notAfter=May 19 /)
    expect(pageOpens(type(m, 'sudo systemctl reload nginx').m)).toBe(true)
  })

  it('проба ничего не меняет, закрытый порт 80 срывает продление, крючок перечитывает nginx сам', () => {
    expect(certUntil(type(late, 'sudo certbot renew --dry-run').m, CERT)).toBe(certUntil(late, CERT))
    const closed = type(late, 'sudo ufw deny 80', 'sudo certbot renew')
    expect(closed).toMatchObject({ code: 1 })
    expect(closed.out).toContain('Timeout during connect (likely firewall problem)')
    const hooked = withFiles(late, { '/etc/letsencrypt/renewal-hooks/deploy/nginx.sh': text('#!/bin/sh\nsystemctl reload nginx\n', { mode: 0o755 }) })
    expect(pageOpens(type(hooked, 'sudo certbot renew').m)).toBe(true)
  })

  it('таймер продлевает сам, выключенный - нет', () => {
    const soon = { ...shop, now: certUntil(shop, CERT)! - 5 * DAY }
    expect(certUntil(passTime(soon, soon.now + DAY).m, CERT)).toBeGreaterThan(certUntil(shop, CERT)!)
    const off = type(soon, 'sudo systemctl disable --now certbot.timer').m
    expect(certUntil(passTime(off, off.now + DAY).m, CERT)).toBe(certUntil(shop, CERT))
    expect(type(shop, 'systemctl list-timers').out).toMatch(/^Tue 2027-03-16 12:47:12 UTC 2h \d+min .* certbot\.timer +certbot\.service$/m)
    expect(type(off, 'systemctl list-timers').out).not.toContain('certbot')
  })

  it('ключ для SSH: закрытая половина только хозяину, старый не затирается', () => {
    const { m } = type(shop, 'ssh-keygen -t ed25519')
    expect(m.disk['/home/deploy/.ssh/id_ed25519']?.mode).toBe(0o600)
    expect(type(m, 'ssh-keygen -lf .ssh/id_ed25519.pub').out).toBe(type(m, 'ssh-keygen -lf .ssh/id_ed25519').out)
    expect(textOf(type(m, 'ssh-keygen -t ed25519').m, '/home/deploy/.ssh/id_ed25519.pub')).toBe(textOf(m, '/home/deploy/.ssh/id_ed25519.pub'))
    expect(type(shop, 'ssh deploy@10.0.0.11').out).toContain('тренажёр: ты уже на сервере')
  })
})

describe('база', () => {
  const URL = 'postgresql://shop:kruzhka-2027@localhost:5432/shop'

  it('пускает по роли и паролю, отказывает словами psql', () => {
    expect(type(shop, 'psql')).toMatchObject({ code: 2, out: 'psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: FATAL:  role "deploy" does not exist\n' })
    expect(type(shop, 'pg_dump shop').out).toMatch(/^pg_dump: error: .*FATAL: {2}role "deploy" does not exist\n$/)
    expect(type(shop, `export DATABASE_URL=${URL}`, 'psql "$DATABASE_URL" -tAc "SELECT count(*) FROM orders"').out).toBe('2048\n')
    expect(type(shop, 'sudo -u postgres psql -c "SELECT count(*) FROM orders"').out).toContain('ERROR:  relation "orders" does not exist')
    expect(type(stopUnit(shop, 'postgresql').m, 'pg_isready')).toMatchObject({ out: '/var/run/postgresql:5432 - no response\n', code: 2 })
  })

  it('копия возвращает столько заказов, сколько было', () => {
    const { m } = type(shop, 'sudo -u postgres pg_dump shop > copy.sql', 'sudo -u postgres psql shop -c "TRUNCATE orders"')
    expect(m.orders).toBe(0)
    expect(type(m, 'sudo -u postgres psql shop < copy.sql').m.orders).toBe(2048)
    // Поверх живых данных обычная копия не ложится, а код выхода всё равно ноль.
    const over = type(shop, 'sudo -u postgres pg_dump shop > copy.sql', 'sudo -u postgres psql shop < copy.sql')
    expect(over).toMatchObject({ code: 0 })
    expect(over.out).toContain('ERROR:  relation "orders" already exists')
  })

  it('на полном диске копия не записывается, и скрипт об этом узнаёт', () => {
    const full = { ...shop, diskBase: shop.diskSize }
    const { out, code } = type(full, `pg_dump ${URL} > /srv/backups/a.sql`)
    expect(out).toBe('pg_dump: error: could not write to output file: No space left on device\n')
    expect(code).toBe(1)
    expect(type(full, `psql ${URL} -c "INSERT INTO orders VALUES (1)"`).out).toContain('No space left on device\nHINT:  Check free disk space.')
  })

  it('.pgpass, открытый чужим, не читает', () => {
    const { m, out } = type(shop, "echo 'localhost:5432:shop:shop:kruzhka-2027' > .pgpass", 'pg_dump -h localhost -U shop shop')
    expect(out).toContain('has group or world access')
    expect(type(m, 'chmod 600 .pgpass', 'pg_dump -h localhost -U shop shop').code).toBe(0)
  })
})

describe('python и фон', () => {
  const run = 'nohup python3 /opt/shop/app.py > app.log 2>&1 &'
  const env = 'export DATABASE_URL=postgresql://shop:kruzhka-2027@localhost:5432/shop'

  it('с nohup и & программа остаётся жить без службы и держит порт', () => {
    const started = type(stopUnit(shop, 'shop-api').m, env, run)
    expect(started.out).toMatch(/^\[1\] \d+\n$/)
    expect(started.m.procs.at(-1)).toMatchObject({ user: 'deploy', ports: [{ port: 8080 }] })
    expect(textOf(started.m, '/home/deploy/app.log')).toBe('nohup: ignoring input\nshop-api 1.4.2 слушает 127.0.0.1:8080\n')
    expect(catalogOpens(started.m)).toBe(true)
    // Служба на занятый порт уже не встанет.
    expect(restartUnit(started.m, 'shop-api').m.units['shop-api.service']?.active).toBe('failed')
    expect(catalogOpens(type(started.m, 'kill %1').m)).toBe(false)
  })

  it('без & честно говорит, что держала бы терминал; ошибка запуска видна как в жизни', () => {
    expect(type(stopUnit(shop, 'shop-api').m, env, 'python3 /opt/shop/app.py')).toMatchObject({ code: 130 })
    expect(type(shop, 'python3 /opt/shop/app.py').out).toMatch(/^Traceback[\s\S]*KeyError: 'DATABASE_URL'\n$/)
    expect(type(shop, env, run, 'cat app.log').out).toContain('OSError: [Errno 98] Address already in use')
    expect(type(shop, 'python3 nofile.py').out).toBe("python3: can't open file '/home/deploy/nofile.py': [Errno 2] No such file or directory\n")
  })

  it('sleep в фоне виден в ps и заканчивается сам', () => {
    const { m } = type(shop, 'sleep 30 &')
    expect(type(m, 'ps').out).toMatch(/ sleep\n/)
    expect(type(m, 'sleep 40', 'jobs').out).toBe('')
    expect(type(shop, 'false &').out).toMatch(/^\[1\] \d+\n\[1\]\+ {2}Exit 1 +false\n$/)
  })

  it('скрипт видит только отданные переменные', () => {
    const { m } = type(shop, "printf '#!/bin/bash\\necho [$X]\\n' > x.sh", 'chmod +x x.sh', 'X=1')
    expect(type(m, './x.sh').out).toBe('[]\n')
    expect(type(m, 'export X', './x.sh').out).toBe('[1]\n')
  })
})

describe('помощники', () => {
  it('lsof находит хозяина порта и удалённый, но открытый файл', () => {
    expect(type(shop, 'sudo lsof -i :8080').out).toMatch(/^python3 +\d+ +shop +3u +IPv4 +\d+ +0t0 +TCP localhost:http-alt \(LISTEN\)$/m)
    expect(type(shop, 'lsof -i :443')).toMatchObject({ out: '', code: 1 })
    const held = { ...shop, procs: shop.procs.map((proc) => (proc.unit === 'shop-api.service' ? { ...proc, open: [{ path: '/var/log/shop.log', size: 5 * 1024 ** 3, deleted: true }] } : proc)) }
    expect(type(held, 'sudo lsof +L1').out).toMatch(/python3 .* 5368709120 +0 +\d+ \/var\/log\/shop\.log \(deleted\)\n/)
  })

  it('jq достаёт поля и спотыкается на странице вместо JSON', () => {
    const ask = (filter: string) => type(shop, `curl -s https://shop.example/api/products | jq ${filter}`)
    expect(ask("'.[0].price'").out).toBe('340\n')
    expect(ask('-r .[].id').out).toBe('1\n2\n3\n')
    expect(ask('length').out).toBe('3\n')
    expect(ask('.name')).toMatchObject({ out: 'jq: error (at <stdin>:1): Cannot index array with "name"\n', code: 5 })
    expect(type(stopUnit(shop, 'shop-api').m, 'curl -s https://shop.example/api/products | jq .').out).toBe('jq: parse error: Invalid numeric literal at line 1, column 7\n')
  })

  it('xargs, seq, basename, dirname, tree, dmesg, last', () => {
    expect(type(shop, 'seq 3 | xargs echo').out).toBe('1 2 3\n')
    expect(type(shop, 'touch a.tmp b.tmp', 'find . -name "*.tmp" | xargs rm', 'ls *.tmp').code).toBe(2)
    expect(type(shop, 'basename /srv/backups/a.sql .sql').out + type(shop, 'dirname /srv/backups/a.sql').out).toBe('a\n/srv/backups\n')
    expect(type(bare, 'sudo apt install -y tree', 'tree /etc/ssh').out).toBe('/etc/ssh\n└── sshd_config\n\n1 directory, 1 file\n')
    expect(type(shop, 'dmesg')).toMatchObject({ out: 'dmesg: read kernel buffer failed: Operation not permitted\n', code: 1 })
    expect(type(shop, 'last').out).toMatch(/^reboot +system boot /m)
  })

  it('у каждой команды есть пояснение по-русски, и у каждого ключа тоже', () => {
    const mine = ['apt', 'apt-get', 'dpkg', 'crontab', 'night', 'ip', 'ping', 'dig', 'host', 'nslookup', 'nc', 'wget', 'ufw', 'openssl', 'certbot', 'ssh', 'ssh-keygen', 'psql', 'pg_dump', 'pg_isready', 'python3', 'nohup', 'jobs', 'lsof', 'dmesg', 'last', 'tree', 'jq', 'xargs', 'basename', 'dirname', 'seq', 'usermod']
    for (const name of mine) {
      const manual = MANUALS[name]!
      for (const one of [manual, ...Object.values(manual.sub ?? {})]) {
        expect(Object.values({ about: one.about, ...one.flags }).filter((said) => !/[а-яё]/i.test(said)), name).toEqual([])
        expect((one.takes ?? []).filter((flag) => !(flag in (one.flags ?? {}))), name).toEqual([])
      }
    }
    expect(orderSaves(shop)).toBe(true)
  })
})
