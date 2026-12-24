import type { Manual } from '@/shared/bench/types'
import { isResult, notHere, parseArgs } from '../args'
import { dockerServer } from '../docker/server'
import { dockerOf } from '../docker/state'
import { exists, freeSpace } from '../fs'
import { CERTBOT_FILES, linkTo, NGINX_FILES, text, withFiles, withoutFiles } from '../machine'
import { portOwner } from '../programs/nginx'
import { enableUnit, startUnit, stopUnit } from '../systemd'
import type { Command, Machine, Result } from '../types'

export const topic = 'Программы и обновления'

interface Package {
  version: string
  about: string
  /** Сколько скачать и сколько займёт на диске, КБ. */
  size: [number, number]
  /** Что ставится вместе с ним само. */
  with?: Record<string, string>
  /** Обновление, которое уже лежит в архиве. */
  next?: string
}

/** Пакеты, которые учебный сервер умеет ставить. */
const CATALOG: Record<string, Package> = {
  nginx: { version: '1.24.0-2ubuntu7', about: 'small, powerful, scalable web/proxy server', size: [552, 1596], with: { 'nginx-common': '1.24.0-2ubuntu7' } },
  'docker.io': { version: '29.10.2-0ubuntu1~24.04.1', about: 'Linux container runtime', size: [76_000, 288_000], with: { 'bridge-utils': '1.7.1-1ubuntu2', containerd: '1.7.28-0ubuntu1~24.04.1', pigz: '2.8-1', runc: '1.3.3-0ubuntu1~24.04.3' } },
  'docker-compose-v2': { version: '5.8.1-0ubuntu1~24.04.1', about: 'tool for running multi-container applications on Docker', size: [14_100, 60_300] },
  tree: { version: '2.1.1-2ubuntu3', about: 'displays an indented directory tree, in color', size: [47, 111] },
  htop: { version: '3.3.0-4build1', about: 'interactive processes viewer', size: [171, 434] },
  jq: { version: '1.7.1-3build1', about: 'lightweight and flexible command-line JSON processor', size: [379, 1105], with: { libjq1: '1.7.1-3build1', libonig5: '6.9.9-1build1' } },
  'bind9-dnsutils': { version: '1:9.18.39-0ubuntu0.24.04.2', about: 'Clients provided with BIND 9', size: [156, 468] },
  lsof: { version: '4.95.0-1build3', about: 'utility to list open files', size: [247, 461] },
  certbot: { version: '2.9.0-1', about: "automatically configure HTTPS using Let's Encrypt", size: [91, 397], with: { 'python3-acme': '2.9.0-1', 'python3-certbot': '2.9.0-1' } },
  git: { version: '1:2.43.0-1ubuntu7.3', about: 'fast, scalable, distributed revision control system', size: [3680, 22_400] },
  curl: { version: '8.5.0-2ubuntu10.6', about: 'command line tool for transferring data with URL syntax', size: [227, 534], next: '8.5.0-2ubuntu10.7' },
  openssl: { version: '3.0.13-0ubuntu3.6', about: 'Secure Sockets Layer toolkit - cryptographic utility', size: [1003, 2115], next: '3.0.13-0ubuntu3.7' },
  cron: { version: '3.0pl1-184ubuntu2', about: 'process scheduling daemon', size: [84, 211] },
  python3: { version: '3.12.3-0ubuntu2', about: 'interactive high-level object-oriented language (default python3 version)', size: [23, 91] },
  'postgresql-16': { version: '16.11-0ubuntu0.24.04.1', about: "The World's Most Advanced Open Source Relational Database", size: [15_600, 45_700] },
}
/** Настоящие пакеты, которых здесь нет: про них нельзя сказать «не найден». */
const REAL = ['ansible', 'ansible-core', 'apache2', 'build-essential', 'docker-compose', 'fail2ban', 'gcc', 'golang', 'make', 'mariadb-server', 'mc', 'memcached', 'mysql-server', 'nano', 'ncdu', 'net-tools', 'nodejs', 'npm', 'postgresql', 'postgresql-client', 'postgresql-client-common', 'python3-pip', 'python3-venv', 'redis', 'redis-server', 'rsync', 'telnet', 'tmux', 'traceroute', 'ufw', 'unzip', 'vim', 'wget', 'zip']

const READING = 'Reading package lists... Done\nBuilding dependency tree... Done\nReading state information... Done\n'
const LOCKED: Result = { err: 'E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)\nE: Unable to acquire the dpkg frontend lock (/var/lib/dpkg/lock-frontend), are you root?\n', code: 100 }
const YES = 'Do you want to continue? [Y/n] y\n'

const kb = (count: number) => (count === 0 ? '0 B' : count >= 1000 && count < 10_000 ? `${count.toLocaleString('en-US')} kB` : count >= 10_000 ? `${(count / 1000).toFixed(count >= 100_000 ? 0 : 1)} MB` : `${count} kB`)
const stale = (m: Machine) => Object.keys(m.packages).filter((name) => CATALOG[name]?.next && m.packages[name] !== CATALOG[name].next)
/** Всё, что стоит на сервере, вместе с пришедшим за компанию. */
const installed = (m: Machine) =>
  Object.entries(m.packages)
    .flatMap(([name, version]) => [{ name, version, auto: false }, ...Object.entries(CATALOG[name]?.with ?? {}).map(([extra, its]) => ({ name: extra, version: its, auto: true }))])
    .filter((item, index, all) => all.findIndex((other) => other.name === item.name) === index)
    .sort((a, b) => (a.name < b.name ? -1 : 1))
const archOf = (name: string) => (/-common$|^certbot|^python3-/.test(name) ? 'all' : 'amd64')

// ---------- что пакет делает после установки ----------

/** Служба из пакета в Debian и Ubuntu включается и запускается сразу, ничего не спрашивая. */
function serve(m: Machine, name: string): { m: Machine; said: string } {
  const on = enableUnit(m, name, true)
  const up = startUnit(on.m, name)
  return { m: up.m, said: on.err + up.err }
}
/** Готовые файлы настроек установка не трогает. */
const place = (m: Machine, files: Parameters<typeof withFiles>[1]) => withFiles(m, Object.fromEntries(Object.entries(files).filter(([path]) => !exists(m, path))))

const DEFAULT_SITE = `server {
	listen 80 default_server;
	listen [::]:80 default_server;

	root /var/www/html;
	index index.html index.htm index.nginx-debian.html;

	server_name _;

	location / {
		try_files $uri $uri/ =404;
	}
}
`
const WELCOME = '<!DOCTYPE html>\n<html>\n<head>\n<title>Welcome to nginx!</title>\n</head>\n<body>\n<h1>Welcome to nginx!</h1>\n<p>If you see this page, the nginx web server is successfully installed and\nworking. Further configuration is required.</p>\n</body>\n</html>\n'

const SETUP: Record<string, (m: Machine) => { m: Machine; said: string }> = {
  nginx: (m) => {
    const fresh = !exists(m, '/etc/nginx/sites-enabled')
    const files = place(m, { ...NGINX_FILES, '/var/www/html/index.html': text(WELCOME) })
    const ready = fresh ? withFiles(files, { '/etc/nginx/sites-available/default': text(DEFAULT_SITE), '/etc/nginx/sites-enabled/default': linkTo('/etc/nginx/sites-available/default') }) : files
    if (!portOwner(ready, 80, 'nginx.service')) return serve(ready, 'nginx')
    const { m: next, err } = enableUnit(ready, 'nginx', true)
    return { m: next, said: `${err}Not attempting to start NGINX, port 80 is already in use.\n` }
  },
  certbot: (m) => serve(place(m, CERTBOT_FILES), 'certbot.timer'),
  'docker.io': (m) => {
    // Файлы те же, что на учебном сервере, где Docker уже стоит. Образы и тома от прошлой установки остаются.
    const sample = Object.entries(dockerServer().disk).filter(([path]) => /docker|containerd|^\/var\/run$/.test(path) && !m.disk[path])
    const ready: Machine = { ...m, disk: { ...m.disk, ...Object.fromEntries(sample) }, docker: dockerOf(m) }
    return ['containerd', 'docker.socket', 'docker'].reduce(({ m: now, said }, unit) => {
      const step = serve(now, unit)
      return { m: step.m, said: said + step.said }
    }, { m: ready, said: '' })
  },
}
/** Что пакет забирает с собой, когда его удаляют. Настройки в /etc остаются. */
const GONE: Record<string, { units: string[]; files: string[] }> = {
  nginx: { units: ['nginx.service'], files: ['/usr/sbin/nginx', '/usr/lib/systemd/system/nginx.service'] },
  certbot: { units: ['certbot.timer'], files: ['/usr/lib/systemd/system/certbot.timer', '/usr/lib/systemd/system/certbot.service'] },
  'docker.io': { units: ['docker.socket', 'docker.service'], files: ['/usr/bin/dockerd', '/run/docker.sock', '/usr/lib/systemd/system/docker.service', '/usr/lib/systemd/system/docker.socket'] },
}

// ---------- apt ----------

const summary = (up: number, fresh: number, gone: number, left: number) => `${up} upgraded, ${fresh} newly installed, ${gone} to remove and ${left} not upgraded.\n`
const files = (m: Machine) => 72_000 + Object.keys(m.disk).length * 3
const CHECKED = 'Scanning processes...\nScanning linux images...\n\nRunning kernel seems to be up-to-date.\n\nNo services need to be restarted.\n'

const missing = (names: string[]): Result => ({ err: READING + names.map((name) => `E: Unable to locate package ${name}\n`).join(''), code: 100 })
/** Нет такого пакета - или есть, но не здесь. */
function unknown(names: string[]): Result | null {
  const lost = names.filter((name) => !CATALOG[name])
  if (lost.length === 0) return null
  const real = lost.filter((name) => REAL.includes(name))
  if (real.length === lost.length) return notHere(`пакет ${real.join(', ')} настоящий, но на учебный сервер не ставится. Здесь есть: ${Object.keys(CATALOG).join(', ')}`)
  return missing(lost.filter((name) => !real.includes(name)))
}

function install(m: Machine, names: string[], yes: boolean): Result {
  const lost = unknown(names)
  if (lost) return lost
  const fresh = names.filter((name) => !m.packages[name])
  const newer = names.filter((name) => stale(m).includes(name))
  let out = READING
  for (const name of names) if (!fresh.includes(name) && !newer.includes(name)) out += `${name} is already the newest version (${m.packages[name]}).\n`
  if (fresh.length + newer.length === 0) return { out: out + summary(0, 0, 0, stale(m).length) }

  const extras = [...new Set(fresh.flatMap((name) => Object.keys(CATALOG[name]!.with ?? {})))].filter((name) => !installed(m).some((item) => item.name === name))
  const all = [...fresh, ...newer]
  const [load, room] = [0, 1].map((at) => all.reduce((sum, name) => sum + CATALOG[name]!.size[at]!, 0)) as [number, number]
  if (freeSpace(m) < room * 1024) return { out, err: "E: You don't have enough free space in /var/cache/apt/archives/.\n", code: 100 }
  if (extras.length > 0) out += `The following additional packages will be installed:\n  ${extras.join(' ')}\n`
  if (fresh.length > 0) out += `The following NEW packages will be installed:\n  ${[...fresh, ...extras].sort().join(' ')}\n`
  if (newer.length > 0) out += `The following packages will be upgraded:\n  ${newer.join(' ')}\n`
  out += `${summary(newer.length, fresh.length + extras.length, 0, stale(m).length - newer.length)}Need to get ${kb(load)} of archives.\nAfter this operation, ${kb(newer.length > 0 && fresh.length === 0 ? 0 : room)} of additional disk space will be used.\n`
  // Лишнего apt не спрашивает: только когда ставит больше, чем просили.
  const asks = !yes && (extras.length > 0 || newer.length > 0)
  if (asks) out += YES

  const versions = Object.fromEntries([...extras.map((name) => [name, fresh.map((of) => CATALOG[of]!.with?.[name]).find(Boolean) ?? '']), ...all.map((name) => [name, CATALOG[name]!.next && newer.includes(name) ? CATALOG[name]!.next! : CATALOG[name]!.version])]) as Record<string, string>
  const order = Object.entries(versions)
  out += order.map(([name, version], index) => `Get:${index + 1} http://archive.ubuntu.com/ubuntu noble/main amd64 ${name} ${archOf(name)} ${version}\n`).join('')
  out += `Fetched ${kb(load)} in 1s (${kb(load)}/s)\n`
  out += order.map(([name, version], index) => `${newer.includes(name) ? '' : `Selecting previously unselected package ${name}.\n`}${index === 0 ? `(Reading database ... ${files(m)} files and directories currently installed.)\n` : ''}Preparing to unpack .../${name}_${version.replace(/^\d+:/, '')}_${archOf(name)}.deb ...\nUnpacking ${name} (${version})${newer.includes(name) ? ` over (${m.packages[name]})` : ''} ...\n`).join('')
  let now: Machine = { ...m, diskBase: m.diskBase + room * 1024, packages: { ...m.packages, ...Object.fromEntries(all.map((name) => [name, versions[name]!])) } }
  for (const [name, version] of order) {
    out += `Setting up ${name} (${version}) ...\n`
    if (!fresh.includes(name) || !SETUP[name]) continue
    const done = SETUP[name](now)
    now = done.m
    out += done.said
  }
  return { m: now, out: `${out}${CHECKED}${asks ? 'тренажёр: на вопрос [Y/n] ответили «да». С ключом -y apt не спрашивает\n' : ''}` }
}

function removePackages(m: Machine, names: string[], purge: boolean): Result {
  const lost = names.filter((name) => !CATALOG[name] && !REAL.includes(name))
  if (lost.length > 0) return missing(lost)
  const own = names.filter((name) => m.packages[name])
  let out = READING + names.filter((name) => !own.includes(name)).map((name) => `Package '${name}' is not installed, so not removed\n`).join('')
  if (own.length === 0) return { out: out + summary(0, 0, 0, stale(m).length) }
  const extras = own.flatMap((name) => Object.keys(CATALOG[name]?.with ?? {}))
  if (extras.length > 0) out += `The following packages were automatically installed and are no longer required:\n  ${extras.join(' ')}\nUse 'sudo apt autoremove' to remove them.\n`
  out += `The following packages will be REMOVED:\n  ${own.map((name) => `${name}${purge ? '*' : ''}`).join(' ')}\n${summary(0, 0, own.length, stale(m).length)}After this operation, ${kb(own.reduce((sum, name) => sum + (CATALOG[name]?.size[1] ?? 0), 0))} disk space will be freed.\n${YES}(Reading database ... ${files(m)} files and directories currently installed.)\n`
  let now = m
  for (const name of own) {
    out += `Removing ${name} (${m.packages[name]}) ...\n`
    const { [name]: _, ...packages } = now.packages
    now = { ...now, packages, diskBase: now.diskBase - (CATALOG[name]?.size[1] ?? 0) * 1024 }
    const gone = GONE[name]
    if (!gone) continue
    now = withoutFiles(gone.units.reduce((at, unit) => stopUnit(at, unit).m, now), ...gone.files, ...(purge && name === 'nginx' ? ['/etc/nginx'] : []))
    now = { ...now, units: Object.fromEntries(Object.entries(now.units).filter(([unit]) => !gone.units.includes(unit))) }
  }
  return { m: now, out }
}

const manual: Manual = {
  about: 'ставит, обновляет и удаляет программы',
  flags: { '-y': 'на все вопросы отвечать «да»', '--installed': 'только то, что уже стоит', '--upgradable': 'только то, для чего есть обновление' },
  sub: {
    update: { about: 'узнать, что нового в архиве; сами программы не меняются' },
    upgrade: { about: 'обновить всё, что стоит' },
    install: { about: 'поставить', args: ['какой пакет'] },
    remove: { about: 'удалить, настройки в /etc останутся', args: ['какой пакет'] },
    purge: { about: 'удалить вместе с настройками', args: ['какой пакет'] },
    autoremove: { about: 'убрать то, что пришло за компанию и больше не нужно' },
    list: { about: 'какие пакеты есть', args: ['какой пакет'] },
    search: { about: 'найти пакет по слову', args: ['какое слово'] },
  },
}

const apt: Command = {
  manual,
  complete: (_, words) => (['install', 'remove', 'purge'].includes(words[0] ?? '') ? Object.keys(CATALOG) : []),
  run: (ctx) => {
    const opts = parseArgs(ctx, manual)
    if (isResult(opts)) return opts
    const { m, user, tty, name: called } = ctx
    const [verb, ...names] = opts.rest
    if (!verb) return { out: 'apt 2.7.14 (amd64)\nUsage: apt [options] command\n' }
    if (verb === 'policy') return { err: 'тренажёр: apt policy здесь нет, установленные версии покажет apt list --installed\n', code: 1 }
    if (!manual.sub?.[verb] || (called === 'apt-get' && (verb === 'list' || verb === 'search'))) return { err: `E: Invalid operation ${verb}\n`, code: 100 }
    // В трубе apt всегда предупреждает: его вывод может поменяться в следующей версии.
    const warn = called === 'apt' && !tty ? '\nWARNING: apt does not have a stable CLI interface. Use with caution in scripts.\n\n' : ''
    const say = (result: Result): Result => ({ ...result, err: warn + (result.err ?? '') })

    if (verb === 'list') return say({ out: `Listing...${tty ? ' Done' : ''}\n${listed(m, names, opts.has('--installed'), opts.has('--upgradable'))}` })
    if (verb === 'search') {
      const found = Object.entries(CATALOG).filter(([key, { about }]) => names.every((word) => `${key} ${about}`.toLowerCase().includes(word.toLowerCase())))
      return say({ out: `Sorting...${tty ? ' Done' : ''}\nFull Text Search...${tty ? ' Done' : ''}\n${found.map(([key, { version, about }]) => `${key}/noble${m.packages[key] ? ',now' : ''} ${version} ${archOf(key)}${m.packages[key] ? ' [installed]' : ''}\n  ${about}\n\n`).join('')}тренажёр: искали среди ${Object.keys(CATALOG).length} пакетов учебного сервера, в настоящем архиве их десятки тысяч\n` })
    }
    if (user !== 'root') return say(verb === 'update' ? { err: 'Reading package lists... Done\nE: Could not open lock file /var/lib/apt/lists/lock - open (13: Permission denied)\nE: Unable to lock directory /var/lib/apt/lists/\n', code: 100 } : LOCKED)
    if (verb === 'update') {
      const count = stale(m).length
      const end = count === 0 ? 'All packages are up to date.\n' : `${count} package${count === 1 ? '' : 's'} can be upgraded. Run 'apt list --upgradable' to see ${count === 1 ? 'it' : 'them'}.\n`
      return say({ out: `Hit:1 http://archive.ubuntu.com/ubuntu noble InRelease\nGet:2 http://security.ubuntu.com/ubuntu noble-security InRelease [126 kB]\nFetched 126 kB in 1s (118 kB/s)\n${READING}${called === 'apt' ? end : ''}` })
    }
    if (verb === 'upgrade') return say(stale(m).length === 0 ? { out: `${READING}Calculating upgrade... Done\n${summary(0, 0, 0, 0)}` } : install(m, stale(m), opts.has('-y')))
    if (verb === 'autoremove') return say({ out: READING + summary(0, 0, 0, stale(m).length) })
    if (names.length === 0) return say({ out: READING + summary(0, 0, 0, stale(m).length) })
    return say(verb === 'install' ? install(m, names, opts.has('-y')) : removePackages(m, names, verb === 'purge'))
  },
}

function listed(m: Machine, names: string[], only: boolean, newer: boolean): string {
  const own = installed(m)
  const other = only || newer ? [] : Object.entries(CATALOG).filter(([name]) => !m.packages[name]).map(([name, { version }]) => ({ name, version, auto: false }))
  return [...own, ...other]
    .filter(({ name }) => (names.length === 0 || names.includes(name)) && (!newer || stale(m).includes(name)))
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map(({ name, version, auto }) => {
      if (newer) return `${name}/noble-updates ${CATALOG[name]!.next} ${archOf(name)} [upgradable from: ${version}]\n`
      return own.some((item) => item.name === name) ? `${name}/noble,now ${version} ${archOf(name)} [installed${auto ? ',automatic' : ''}]\n` : `${name}/noble ${version} ${archOf(name)}\n`
    })
    .join('')
}

const dpkgManual: Manual = { about: 'что уже стоит на сервере', flags: { '-l': 'список пакетов с версиями' }, args: ['какой пакет'] }
const dpkg: Command = {
  manual: dpkgManual,
  run: (ctx) => {
    const opts = parseArgs(ctx, dpkgManual)
    if (isResult(opts)) return opts
    if (!opts.has('-l')) return notHere('dpkg здесь показывает список пакетов: dpkg -l')
    const [word] = opts.rest
    const fits = new RegExp(`^${(word ?? '*').replace(/[.+]/g, '\\$&').replaceAll('*', '.*')}$`)
    const rows = installed(ctx.m).filter(({ name }) => fits.test(name))
    if (rows.length === 0) return { err: `dpkg-query: no packages found matching ${word}\n`, code: 1 }
    const about = (name: string) => CATALOG[name]?.about ?? CATALOG[Object.keys(CATALOG).find((key) => CATALOG[key]!.with?.[name]) ?? '']?.about ?? ''
    const [nameWidth, versionWidth] = [Math.max(14, ...rows.map(({ name }) => name.length)), Math.max(12, ...rows.map(({ version }) => version.length))]
    const line = (flags: string, name: string, version: string, arch: string, text: string) => `${flags} ${name.padEnd(nameWidth)} ${version.padEnd(versionWidth)} ${arch.padEnd(12)} ${text}\n`
    const head = `Desired=Unknown/Install/Remove/Purge/Hold\n| Status=Not/Inst/Conf-files/Unpacked/halF-conf/Half-inst/trig-aWait/Trig-pend\n|/ Err?=(none)/Reinst-required (Status,Err: uppercase=bad)\n${line('||/', 'Name', 'Version', 'Architecture', 'Description')}+++-${'='.repeat(nameWidth)}-${'='.repeat(versionWidth)}-${'='.repeat(12)}-${'='.repeat(33)}\n`
    return { out: head + rows.map(({ name, version }) => line('ii ', name, version, archOf(name), about(name))).join('') }
  },
}

export const commands: Record<string, Command> = { apt, 'apt-get': apt, dpkg }
