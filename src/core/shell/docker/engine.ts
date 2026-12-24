import { makeDir, parentOf, exists, isError } from '../fs'
import type { Machine, Proc } from '../types'
import { filesOf } from './inner'
import { freeIp } from './net'
import { farewell, isPolite, startInside } from './programs'
import { askFrom } from './serve'
import { hasTool } from './sh'
import { containerById, dockerOf, dropVolume, findImage, findNetwork, findVolume, imageOf, newVolume, patchContainer, putVolume, save, usersOf, writeLog } from './state'
import { hex } from './text'
import type { Container, Health, Image, Mount } from './types'

/** Жизнь контейнеров: создать, запустить, остановить, удалить и то, что Docker делает сам: перезапускает упавших и следит за здоровьем. */

/** Чего хотят от нового контейнера. Чего нет - берётся из образа. */
export interface Spec {
  image: string
  name?: string
  cmd?: string[]
  entrypoint?: string[]
  env?: Record<string, string>
  ports?: Container['ports']
  mounts?: Mount[]
  /** Том без имени: только место внутри. */
  loose?: string[]
  networks?: string[]
  aliases?: string[]
  restart?: Container['restart']
  memLimit?: number
  autoRemove?: boolean
  init?: boolean
  user?: string
  workdir?: string
  /** null - проверку здоровья выключили. */
  health?: Health | null
  project?: string
  service?: string
  config?: string
}

const FIRST = ['hopeful', 'quiet', 'brave', 'sleepy', 'clever', 'jolly', 'patient', 'gentle', 'eager', 'nifty', 'calm', 'bold']
const LAST = ['turing', 'lovelace', 'hopper', 'ritchie', 'kepler', 'curie', 'tesla', 'noether', 'bohr', 'shannon', 'morse', 'wozniak']
const freeName = (m: Machine): string => {
  const { nextId, containers } = dockerOf(m)
  for (let step = nextId * 5; ; step++) {
    const name = `${FIRST[step % FIRST.length]}_${LAST[(step * 7 + 3) % LAST.length]}`
    if (!containers.some((item) => item.name === name)) return name
  }
}

/** Дать контейнеру его места для данных. Пустой именованный том сначала наполняется тем, что лежало на этом месте в образе. */
function prepareMounts(m: Machine, image: Image, spec: Spec): { m: Machine; mounts: Mount[] } {
  let now = m
  const mounts: Mount[] = []
  const volume = (name: string, to: string, readonly: boolean, anonymous: boolean) => {
    const files = Object.fromEntries(Object.entries(image.files).flatMap(([path, text]) => (path.startsWith(`${to}/`) && path !== `${to}/` ? [[path.slice(to.length + 1), text]] : [])))
    const old = findVolume(now, name)
    if (!old) now = putVolume(now, newVolume(now, name, { files, anonymous, ...(spec.project && { project: spec.project }) }))
    else if (Object.keys(old.files).length === 0 && Object.keys(files).length > 0) now = putVolume(now, { ...old, files })
    mounts.push({ kind: 'volume', from: name, to, readonly })
  }
  for (const mount of spec.mounts ?? []) {
    if (mount.kind === 'volume') volume(mount.from, mount.to, mount.readonly, findVolume(now, mount.from)?.anonymous ?? false)
    else {
      // Папки нет - Docker молча создаёт её пустой, от root. Опечатка в пути выглядит как пропавшие файлы.
      const lost: string[] = []
      for (let at = mount.from; !exists(now, at); at = parentOf(at)) lost.unshift(at)
      for (const path of lost) {
        const next = makeDir(now, path, 'root')
        if (!isError(next)) now = next
      }
      mounts.push(mount)
    }
  }
  for (const to of [...(spec.loose ?? []), ...image.volumes]) if (!mounts.some((mount) => mount.to === to)) volume(hex(`том ${dockerOf(now).nextId} ${to} ${m.now}`), to, false, true)
  return { m: now, mounts }
}

export function create(m: Machine, spec: Spec): { m: Machine; id: string } | { error: string } {
  const image = findImage(m, spec.image)!
  const busy = spec.name && dockerOf(m).containers.find((item) => item.name === spec.name)
  if (busy) return { error: `Conflict. The container name "/${busy.name}" is already in use by container "${busy.id}". You have to remove (or rename) that container to be able to reuse that name.` }
  const { nextId } = dockerOf(m)
  const name = spec.name ?? freeName(m)
  const prepared = prepareMounts(m, image, spec)
  const argv = [...(spec.entrypoint ?? image.entrypoint), ...(spec.cmd?.length ? spec.cmd : spec.entrypoint ? [] : image.cmd)]
  const id = hex(`контейнер ${nextId} ${name} ${m.now}`)
  const container: Container = {
    id, name, image: spec.image, imageId: image.id, command: argv.join(' '), created: m.now, started: 0, state: 'created', exitCode: 0, oom: false, restarts: 0, restart: spec.restart ?? 'no', health: 'none',
    env: { ...image.env, ...spec.env }, ports: spec.ports ?? [], mounts: prepared.mounts, networks: spec.networks ?? ['bridge'], aliases: spec.aliases ?? [], memLimit: spec.memLimit ?? 0, cpu: 0, mem: 0, log: [], files: {},
    argv, user: spec.user ?? image.user, workdir: spec.workdir ?? image.workdir, exposed: image.expose, healthcheck: spec.health === undefined ? image.health : spec.health, sickSince: null, finished: 0, nextTry: 0, byHand: false,
    autoRemove: spec.autoRemove ?? false, init: spec.init ?? false, pid: null, ips: {}, listen: [], gone: [], ...(spec.project && { project: spec.project, service: spec.service, config: spec.config }),
  }
  return { m: save(prepared.m, { containers: [container, ...dockerOf(prepared.m).containers], nextId: nextId + 1 }), id }
}

/** Порт сервера занят другим контейнером или программой самого сервера: у этих случаев разный конец строки. */
function portTrouble(m: Machine, c: Container): string | null {
  const same = (a: string, b: string) => a === b || a === '0.0.0.0' || b === '0.0.0.0'
  for (const port of c.ports) {
    const head = `failed to set up container networking: driver failed programming external connectivity on endpoint ${c.name} (${hex(`дверь ${c.id}`)}): `
    if (dockerOf(m).containers.some((item) => item.id !== c.id && item.state === 'running' && item.ports.some((other) => other.host === port.host && same(other.ip, port.ip)))) return `${head}Bind for ${port.ip}:${port.host} failed: port is already allocated`
    if (m.procs.some((proc) => !proc.container && proc.ports.some((other) => other.proto === 'tcp' && other.port === port.host && same(other.ip, port.ip)))) return `${head}failed to bind host port ${port.ip}:${port.host}/tcp: address already in use`
  }
  return null
}

const uidName = (m: Machine, c: Container) => {
  const uid = c.running?.program === 'postgres' || c.running?.program === 'redis' ? 999 : Number((c.user || '0').split(':')[0]) || 0
  return Object.entries(m.users).find(([, user]) => user.uid === uid)?.[0] ?? String(uid)
}

/** Процессы на самом сервере: программа контейнера видна и снаружи, а каждый проброшенный порт держит docker-proxy. */
function hostProcs(m: Machine, c: Container): Proc[] {
  const base = { ppid: 1, started: m.now, container: c.id }
  const main: Proc = { ...base, pid: m.nextPid, user: uidName(m, c), command: `${c.running?.program === 'nginx' ? 'nginx: master process ' : ''}${c.argv.filter((word) => !word.endsWith('entrypoint.sh')).join(' ')}`, cpu: c.cpu, mem: c.mem, stat: 'Ss', ports: c.networks.includes('host') ? c.listen : [] }
  const [ip = ''] = Object.values(c.ips)
  const doors = c.networks.includes('host') ? [] : c.ports.flatMap((port) => (port.ip === '0.0.0.0' ? ['0.0.0.0', '[::]'] : [port.ip]).map((at) => ({ at, port })))
  return [main, ...doors.map(({ at, port }, index): Proc => ({ ...base, pid: m.nextPid + 1 + index, user: 'root', command: `/usr/bin/docker-proxy -proto tcp -host-ip ${at === '[::]' ? '::' : at} -host-port ${port.host} -container-ip ${ip} -container-port ${port.inner} -use-listen-fd`, cpu: 0, mem: 3.4, stat: 'Sl', ports: [{ proto: 'tcp', ip: at, port: port.host }] }))]
}

/** Одна попытка запуска. Ошибка - то, чем отвечает сам Docker; если программа просто упала, это не ошибка запуска. */
export function launch(m: Machine, id: string): { m: Machine; error?: { text: string; code: number } } {
  const c = containerById(m, id)!
  const lost = c.networks.find((name) => !findNetwork(m, name))
  const trouble = lost ? `failed to set up container networking: network ${lost} not found` : portTrouble(m, c)
  if (trouble) return { m, error: { text: trouble, code: 125 } }
  const ips = Object.fromEntries(c.networks.flatMap((name) => (findNetwork(m, name)!.subnet ? [[name, c.ips[name] ?? freeIp(m, findNetwork(m, name)!)]] : [])))
  const ready = patchContainer(m, id, { state: 'running', started: m.now, ips, oom: false, byHand: false, health: c.healthcheck ? 'starting' : 'none', sickSince: null })
  const life = startInside(ready, id)
  if (life.broken) return { m: patchContainer(m, id, { exitCode: life.broken.code }), error: life.broken }
  let next = writeLog(life.m, id, life.log)
  if (!life.up) return { m: finish({ ...next, now: Math.max(next.now, m.now) }, id, life.exit ?? 0) }
  if (c.memLimit > 0 && life.up.mem > c.memLimit) return { m: finish(next, id, 137, true) }
  next = patchContainer(next, id, { ...life.up })
  const procs = hostProcs(next, containerById(next, id)!)
  return { m: patchContainer({ ...next, procs: [...next.procs, ...procs], nextPid: next.nextPid + procs.length }, id, { pid: procs[0]!.pid }) }
}

/** Docker ждёт перед новой попыткой всё дольше: 0,1 с, 0,2, 0,4 и так до минуты. */
const pause = (tries: number) => Math.min(60_000, 100 * 2 ** Math.min(tries, 12))

/** Программа внутри закончилась: сама, по просьбе или её убили. */
export function finish(m: Machine, id: string, code: number, oom = false): Machine {
  const c = containerById(m, id)!
  const again = !c.byHand && (c.restart === 'always' || c.restart === 'unless-stopped' || (c.restart === 'on-failure' && code !== 0))
  const next = patchContainer({ ...m, procs: m.procs.filter((proc) => proc.container !== id) }, id, { state: again ? 'restarting' : 'exited', exitCode: code, oom, finished: m.now, nextTry: m.now + pause(c.restarts), pid: null, ips: {}, listen: [], running: undefined, cpu: 0, mem: 0, health: 'none' })
  return c.autoRemove && !again ? remove(next, id, true) : next
}

/** Остановить вежливо. Кто SIGTERM не слышит, того через десять секунд убивают: код 137. */
export function stop(m: Machine, id: string, kill = false): Machine {
  const c = containerById(m, id)!
  const byHand = patchContainer(m, id, { byHand: true })
  if (c.state === 'restarting') return patchContainer(byHand, id, { state: 'exited' })
  if (c.state !== 'running') return byHand
  if (kill) return finish(byHand, id, 137)
  const polite = isPolite(c)
  const seconds = polite || c.init ? 0.4 : 10.2
  return finish(writeLog({ ...byHand, now: m.now + seconds * 1000 }, id, farewell(c, m.now), m.now), id, polite ? 0 : c.init ? 143 : 137)
}

export function remove(m: Machine, id: string, volumes = false): Machine {
  const c = containerById(m, id)!
  const next = save({ ...m, procs: m.procs.filter((proc) => proc.container !== id) }, { containers: dockerOf(m).containers.filter((item) => item.id !== id) })
  if (!volumes) return next
  return c.mounts.filter((mount) => mount.kind === 'volume' && findVolume(next, mount.from)?.anonymous && usersOf(next, mount.from).length === 0).reduce((now, mount) => dropVolume(now, mount.from), next)
}

// ---------- то, что Docker делает сам ----------

/** Проверка здоровья: та же команда, что в HEALTHCHECK, изнутри контейнера. Нет в образе curl - не пройдёт и проверка через curl. */
function passes(m: Machine, c: Container): boolean {
  const { test } = c.healthcheck!
  const line = test[0] === 'sh' && test[1] === '-c' ? (test[2] ?? '') : test.join(' ')
  const [tool = ''] = line.trim().split(/\s+/)
  if (tool === 'exit' || tool === 'true' || tool === 'false') return tool === 'true' || line.trim() === 'exit 0'
  if (!hasTool(imageOf(m, c), filesOf(m, c), tool.replace(/^.*\//, ''))) return false
  const program = c.running?.program
  if (tool === 'pg_isready' || tool === 'psql') return program === 'postgres' && Number(c.running?.readyAt ?? 0) <= m.now
  if (tool === 'redis-cli') return program === 'redis'
  const [url, scheme, host = '', port, path = '/'] = /(https?):\/\/([^:/'"\s]+)(?::(\d+))?(\/[^'"\s),]*)?/.exec(line) ?? []
  if (!url) return true
  const reply = askFrom(m, c, { scheme: scheme as 'http' | 'https', host, port: Number(port ?? (scheme === 'https' ? 443 : 80)), path, method: 'GET', insecure: false }, 'health')
  return reply !== 'noname' && reply.status !== null && reply.status < 400
}

function checkHealth(m: Machine, id: string): Machine {
  const c = containerById(m, id)!
  if (!c.healthcheck) return m
  const { interval, startPeriod, retries } = c.healthcheck
  if (m.now - c.started < interval * 1000) return m
  if (passes(m, c)) return c.health === 'healthy' && c.sickSince === null ? m : patchContainer(m, id, { health: 'healthy', sickSince: null })
  const since = c.sickSince ?? (c.health === 'healthy' ? m.now : c.started + Math.max(interval, startPeriod) * 1000)
  const health = m.now - since >= (retries - 1) * interval * 1000 ? 'unhealthy' : c.health
  return patchContainer(m, id, { sickSince: since, health })
}

/** Пока время шло, упавший контейнер пробовал встать снова и снова. */
function retry(m: Machine, id: string): Machine {
  let now = m
  for (let guard = 0; guard < 14; guard++) {
    const c = containerById(now, id)
    if (c?.state !== 'restarting' || c.nextTry > m.now) break
    // Долгий простой не проигрываем попытка за попыткой: считаем их и показываем последние.
    const skipped = guard === 0 ? Math.max(0, Math.floor((m.now - c.nextTry) / 60_300) - 3) : 0
    const at = c.nextTry + skipped * 60_300
    const { m: next, error } = launch(patchContainer({ ...now, now: at }, id, { restarts: c.restarts + skipped + 1 }), id)
    now = error ? finish(next, id, error.code) : next
  }
  return { ...now, now: m.now }
}

/** Сервис Docker выключали или перезапускали: контейнеры гаснут вместе с ним, а поднимаются только те, кому велено. */
function follow(m: Machine, pid: number | null, since: number): Machine {
  let now = m
  for (const { id, state, byHand } of dockerOf(m).containers) {
    if (state !== 'running' && state !== 'restarting') continue
    now = patchContainer(finish(patchContainer(now, id, { byHand: true }), id, 0), id, { byHand })
  }
  now = save(now, { daemon: pid })
  if (pid === null) return now
  const waiting = dockerOf(m).containers.filter((c) => c.restart === 'always' || (c.restart === 'unless-stopped' && !c.byHand && c.state !== 'created'))
  for (const { id } of [...waiting].reverse()) if (containerById(now, id)) now = { ...launch({ ...now, now: Math.min(m.now, since + 1500) }, id).m, now: m.now }
  return now
}

/** Довести Docker до сегодняшней минуты. Вызывается перед каждой командой docker и перед каждым запросом к магазину. */
export function tick(m: Machine): Machine {
  if (!m.docker) return m
  const unit = m.units['docker.service']
  const pid = unit?.active === 'active' ? unit.pid : null
  let now = pid === m.docker.daemon ? m : follow(m, pid, unit?.since ?? m.now)
  if (pid === null) return now
  for (const { id } of dockerOf(now).containers) {
    const c = containerById(now, id)!
    if (c.state === 'running' && !now.procs.some((proc) => proc.pid === c.pid)) now = finish(now, id, 137)
    else if (c.running?.until && Number(c.running.until) <= now.now) now = { ...finish({ ...now, now: Number(c.running.until) }, id, 0), now: now.now }
    now = retry(now, id)
    if (containerById(now, id)?.state === 'running') now = checkHealth(now, id)
  }
  return now
}
