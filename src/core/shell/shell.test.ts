import { describe, expect, it } from 'vitest'
import { plain } from '@/shared/bench/ansi'
import { kubeLaptop, shopCluster } from '@/core/cluster'
import { gitLaptop } from '@/core/git'
import { catalogOpens, certText, orderSaves, pageOpens, patchFile, reboot, reloadUnit, runLine, saveText, shopServer, startUnit, stopUnit, text, textOf, usedSpace, visit, withFiles, GB, type Machine } from '.'

/** Набрать строки подряд, вернуть сервер и последний ответ. */
function type(m: Machine, ...lines: string[]) {
  let state = m
  let out = ''
  let code = 0
  for (const line of lines) {
    const result = runLine(state, line)
    state = result.state
    out = plain(result.out)
    code = result.code
  }
  return { m: state, out, code }
}
const server = shopServer()

describe('оболочка', () => {
  it('ходит по папкам и говорит об ошибках словами bash', () => {
    expect(type(server, 'pwd').out).toBe('/home/deploy\n')
    expect(type(server, 'cd /etc/nginx', 'pwd').out).toBe('/etc/nginx\n')
    expect(type(server, 'cd nofile')).toMatchObject({ out: '-bash: cd: nofile: No such file or directory\n', code: 1 })
    expect(type(server, 'cat /etc/shadow')).toMatchObject({ out: 'cat: /etc/shadow: Permission denied\n', code: 1 })
    expect(type(server, 'nosuch')).toMatchObject({ out: 'nosuch: command not found\n', code: 127 })
    expect(type(server, 'docker ps').out).toContain('sudo apt install docker.io')
  })

  it('соединяет команды трубой, стрелками и условиями', () => {
    expect(type(server, "awk '{print $9}' /var/log/nginx/access.log | sort | uniq -c | sort -nr | head -1").out).toMatch(/^ +50 200\n$/)
    expect(type(server, 'echo привет > a.txt', 'echo ещё >> a.txt', 'cat a.txt').out).toBe('привет\nещё\n')
    expect(type(server, 'false && echo нет; echo да').out).toBe('да\n')
    expect(type(server, 'ls nofile || echo запасной').out).toBe("ls: cannot access 'nofile': No such file or directory\nзапасной\n")
    expect(type(server, 'ls nofile 2>/dev/null').out).toBe('')
    expect(type(server, 'false | true; echo $?').out).toBe('0\n')
  })

  it('подставляет переменные, звёздочки и ответ команды', () => {
    expect(type(server, 'NAME=shop', 'echo "$NAME-$(date +%F)" \'$NAME\'').out).toBe('shop-2027-03-16 $NAME\n')
    expect(type(server, 'echo $(date +%F | cut -d- -f1) год').out).toBe('2027 год\n')
    expect(type(server, 'cd /var/log/nginx', 'ls *.log').out).toBe('access.log  error.log\n')
    expect(type(server, 'export A=1', "bash -c 'echo'").code).toBe(2)
  })

  it('стрелку открывает сама оболочка, поэтому sudo ей не помогает', () => {
    expect(type(server, 'sudo echo x > /etc/motd')).toMatchObject({ out: '-bash: /etc/motd: Permission denied\n', code: 1 })
    expect(type(server, 'echo x | sudo tee /etc/motd', 'cat /etc/motd').out).toBe('x\n')
  })

  it('скрипт: права, set -e, код выхода', () => {
    const { state } = saveText(server, '/home/deploy/run.sh', '#!/bin/bash\nset -euo pipefail\necho раз\nfalse\necho два\n')
    expect(type(state, './run.sh')).toMatchObject({ out: '-bash: ./run.sh: Permission denied\n', code: 126 })
    expect(type(state, 'chmod +x run.sh', './run.sh')).toMatchObject({ out: 'раз\n', code: 1 })
    const windows = saveText(server, '/home/deploy/win.sh', '#!/bin/bash\r\necho hi\r\n').state
    expect(type(windows, 'chmod +x win.sh', './win.sh')).toMatchObject({ out: '-bash: ./win.sh: cannot execute: required file not found\n', code: 127 })
  })

  it('чужое не трогает, root может всё', () => {
    expect(type(server, 'rm /etc/hostname').out).toBe("rm: cannot remove '/etc/hostname': Permission denied\n")
    expect(type(server, 'sudo rm /etc/hostname', 'ls /etc/hostname').code).toBe(2)
    expect(type(server, 'sudo -i', 'whoami').out).toBe('root\n')
    expect(type(server, 'sudo -i', 'exit', 'whoami').out).toBe('deploy\n')
    expect(type(server, 'rm -rf /').out).toContain('dangerous')
  })
})

describe('магазин на сервере', () => {
  it('здоровый: страница, каталог и заказ проходят до базы', () => {
    expect([pageOpens(server), catalogOpens(server), orderSaves(server)]).toEqual([true, true, true])
    expect(visit(server, { scheme: 'http' })).toMatchObject({ status: 301, location: 'https://shop.example/' })
    const after = visit(server, { path: '/api/orders', method: 'POST' })
    expect(after.m.orders).toBe(server.orders + 1)
    expect(textOf(after.m, '/var/log/nginx/access.log')).toMatch(/"POST \/api\/orders HTTP\/1\.1" 201 /)
  })

  it('api остановлен - 502 и строка в error.log, главная при этом жива', () => {
    const { m } = stopUnit(server, 'shop-api')
    const answer = visit(m, { path: '/api/products' })
    expect(answer.status).toBe(502)
    expect(textOf(answer.m, '/var/log/nginx/error.log')).toContain('connect() failed (111: Connection refused) while connecting to upstream')
    expect(pageOpens(m)).toBe(true)
  })

  it('без DATABASE_URL api падает пять раз, и systemd сдаётся', () => {
    const broken = patchFile(server, '/etc/shop/app.env', (body) => body.replace(/^DATABASE_URL.*\n/m, ''))
    const { m, code } = startUnit(stopUnit(broken, 'shop-api').m, 'shop-api')
    expect(code).toBe(0)
    expect(m.units['shop-api.service']).toMatchObject({ active: 'failed', status: '1/FAILURE' })
    const said = m.journal.filter((line) => line.unit === 'shop-api.service').map((line) => line.text)
    expect(said).toContain("KeyError: 'DATABASE_URL'")
    expect(said).toContain('shop-api.service: Start request repeated too quickly.')
  })

  it('ошибка в настройках nginx: reload её не пускает, restart роняет сайт', () => {
    const broken = patchFile(server, '/etc/nginx/sites-available/shop', (body) => body.replace('proxy_pass http://127.0.0.1:8080;', 'proxy_pass http://127.0.0.1:8080'))
    expect(pageOpens(broken)).toBe(true)
    const { m, err } = startUnit(stopUnit(broken, 'nginx').m, 'nginx')
    expect(err).toContain('Job for nginx.service failed because the control process exited with error code.')
    expect(m.journal.at(-4)?.text ?? '').toMatch(/nginx/)
    expect(visit(m).failure).toBe('refused')
  })

  it('после перезагрузки встаёт только то, что включено', () => {
    expect(orderSaves(reboot(server))).toBe(true)
    const off = { ...server, units: { ...server.units, 'nginx.service': { ...server.units['nginx.service']!, enabled: false } } }
    expect(pageOpens(off)).toBe(true)
    expect(pageOpens(reboot(off))).toBe(false)
  })

  it('место кончилось: каталог жив, заказ не сохраняется', () => {
    const full = { ...server, diskBase: server.diskSize }
    expect([catalogOpens(full), orderSaves(full)]).toEqual([true, false])
  })
})

it('новый сертификат на диске nginx замечает только после reload', () => {
  const day = 86_400_000
  const old = patchFile(server, '/etc/letsencrypt/live/shop.example/fullchain.pem', () => certText(server.now - 91 * day, server.now - day))
  const { m: expired } = startUnit(stopUnit(old, 'nginx').m, 'nginx')
  expect(visit(expired).failure).toBe('expired')
  const renewed = patchFile(expired, '/etc/letsencrypt/live/shop.example/fullchain.pem', () => certText(server.now, server.now + 90 * day))
  expect(visit(renewed).failure).toBe('expired')
  expect(pageOpens(reloadUnit(renewed, 'nginx').m)).toBe(true)
})

it('стыки: замены через «;», опустошённый файл, подпись коммита в редакторе, магазин в кластере', () => {
  expect(type(server, "echo раз два | sed 's/раз/один/; s/два/три/'").out).toBe('один три\n')
  const heavy = withFiles(server, { '/var/log/shop/debug.log': text('x\n', { size: 20 * GB }) })
  const { m: light } = type(heavy, 'sudo truncate -s 0 /var/log/shop/debug.log')
  expect(usedSpace(light)).toBeLessThan(usedSpace(heavy) - 19 * GB)
  const repo = gitLaptop({ past: [{ message: 'Первый', files: { 'a.txt': 'раз\n' } }] })
  const { state, edit } = runLine(type(repo, 'echo два >> a.txt', 'git add a.txt').m, 'git commit')
  expect(edit).toBeDefined()
  const saved = saveText(state, edit!.path, 'Второй\n')
  expect(saved.out).toMatch(/\[main [0-9a-f]{7}\] Второй/)
  expect(type(kubeLaptop({ cluster: shopCluster() }), 'curl -s -o /dev/null -w %{http_code} https://shop.example').out).toBe('200\n')
})

it('мелочи, по которым узнают настоящий сервер', () => {
  expect(type(server, 'cd -').out).toBe('-bash: cd: OLDPWD not set\n')
  expect(type(server, 'ls -ld /home /var/log').out).toMatch(/root root .*\/home\n.*root root .*\/var\/log\n/)
  expect(type(server, 'df -h /').out).not.toContain('tmpfs')
  expect(type(server, 'sudo sshd -t')).toMatchObject({ out: '', code: 0 })
  expect(type(server, 'uname -r').out).toMatch(/generic/)
  expect(type(server, 'grep -rln 8080 /etc/nginx').out).toBe('/etc/nginx/sites-available/shop\n')
  expect(type(server, 'for f in *; do echo $f; done').out).toContain('тренажёр:')
  const down = startUnit(stopUnit(patchFile(server, '/etc/shop/app.env', () => 'PORT=8080\n'), 'shop-api').m, 'shop-api').m
  expect(type(down, 'systemctl status shop-api').out).toMatch(/Active: failed \(Result: exit-code\) since/)
  const said = down.journal.filter((line) => line.unit === 'shop-api.service').map((line) => line.text)
  expect(said.at(-4)).toContain('restart counter is at 5')
  expect(said.indexOf("KeyError: 'DATABASE_URL'")).toBeGreaterThan(said.lastIndexOf('Stopped shop-api.service - Shop API.') + 1)
  const site = withFiles(server, { '/etc/nginx/conf.d/extra.conf': 'server { listen 81; }' })
  expect(type(site, 'sudo systemctl reload nginx', 'curl -s -o /dev/null -w %{http_code} http://localhost:81').out).toBe('404\n')
})
