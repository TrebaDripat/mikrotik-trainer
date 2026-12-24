import type { Machine } from '../../types'
import { build } from '../build'
import { create, launch, remove, stop, tick, type Spec } from '../engine'
import { pull } from '../images'
import type { Row } from '../progress'
import { addNetwork, containerById, dockerOf, dropVolume, findImage, findNetwork, findVolume, newVolume, putVolume, save } from '../state'
import { hex } from '../text'
import type { Container } from '../types'
import type { Project, Service } from './project'

/** Поднять и погасить проект: сеть, тома, образы, потом контейнеры в порядке зависимостей. */

export interface Outcome {
  m: Machine
  rows: Row[]
  /** Что печатала сборка. */
  text: string
  error?: string
}

export const containersOf = (m: Machine, project: string, service?: string) => dockerOf(m).containers.filter((item) => item.project === project && (service === undefined || item.service === service))
const nameFor = (project: Project, service: Service) => service.containerName ?? `${project.name}-${service.name}-1`

/** Выбранные службы и все, от кого они зависят. */
export function pickServices(project: Project, names: string[], alone = false): Service[] {
  if (names.length === 0) return project.services
  const wanted = new Set(names)
  if (!alone) for (let size = 0; size < wanted.size; ) {
    size = wanted.size
    for (const item of project.services) if (wanted.has(item.name)) for (const need of Object.keys(item.depends)) wanted.add(need)
  }
  return project.services.filter((item) => wanted.has(item.name))
}

/** Отпечаток настроек: по нему Compose решает, пересоздавать ли контейнер. Порядок запуска и сборка в него не входят. */
const printOf = ({ depends: _depends, build: _build, ...rest }: Service) => hex(JSON.stringify(rest))

function getImage(m: Machine, service: Service, rebuild: boolean, noCache: boolean, user: string, tty: boolean): { m: Machine; row?: Row; text: string; error?: string } {
  const started = m.now
  const done = (next: Machine, status: string): Row => ({ kind: 'Image', name: service.image, status, seconds: (next.now - started) / 1000 })
  if (!rebuild) {
    if (findImage(m, service.image)) return { m, text: '' }
    const got = pull(m, service.image)
    if (got.m) return { m: got.m, row: done(got.m, 'Pulled'), text: '' }
    // Есть из чего собрать - отказ реестра не беда.
    if (!service.build) return { m, text: '', row: { ...done(m, 'Error'), bad: true }, error: got.note ? `тренажёр: ${got.note}` : `Error response from daemon: ${got.error}` }
  }
  const { context, dockerfile, args, target } = service.build!
  const built = build(m, { context, file: dockerfile && `${context}/${dockerfile}`, tags: [service.image], args, noCache, target, user }, !tty)
  return built.image ? { m: built.m, row: done(built.m, 'Built'), text: built.text } : { m: built.m, text: built.text, error: '' }
}

export function buildAll(m: Machine, services: Service[], user: string, noCache: boolean, tty: boolean): Outcome {
  let now = m
  let text = ''
  const rows: Row[] = []
  for (const service of services.filter((item) => item.build)) {
    const done = getImage(now, service, true, noCache, user, tty)
    now = done.m
    text += done.text
    if (done.row) rows.push(done.row)
    if (done.error !== undefined) return { m: now, rows, text, error: done.error }
  }
  return { m: now, rows, text }
}

/** Дождаться, пока зависимость станет здорова. Строка - почему не дождались. */
function waitFor(m: Machine, id: string, name: string): { m: Machine; error?: string } {
  let now = tick(m)
  const c = containerById(now, id)
  if (c && !c.healthcheck) return { m: now, error: `container ${name} has no healthcheck configured` }
  for (let step = 0; step < 400; step++) {
    const state = containerById(now, id)
    if (!state || state.state === 'exited') return { m: now, error: `container ${name} exited (${state?.exitCode ?? 1})` }
    if (state.health === 'healthy') return { m: { ...now, now: now.now + 100 }, error: undefined }
    if (state.health === 'unhealthy' || (state.state === 'restarting' && state.restarts > 0)) return { m: now, error: `container ${name} is unhealthy` }
    now = tick({ ...now, now: now.now + 500 })
  }
  return { m: now, error: `container ${name} is unhealthy` }
}

export interface UpOptions {
  names: string[]
  build: boolean
  recreate: boolean
  alone: boolean
  orphans: boolean
  user: string
  tty: boolean
}

export function up(m: Machine, project: Project, options: UpOptions): Outcome {
  const services = pickServices(project, options.names, options.alone)
  const rows: Row[] = []
  let now = m
  let text = ''
  const fail = (error: string): Outcome => ({ m: now, rows, text, error })

  for (const service of services) {
    const done = getImage(now, service, options.build && service.build !== null, false, options.user, options.tty)
    now = done.m
    text += done.text
    if (done.row) rows.push(done.row)
    if (done.error !== undefined) return fail(done.error)
  }

  /** Когда за вещь взялись: у каждой строки время своё. */
  const began = new Map<string, number>()
  const note = (kind: Row['kind'], name: string, status: string, bad?: true) => {
    if (!began.has(name)) began.set(name, now.now)
    const row: Row = { kind, name, status, seconds: (now.now - began.get(name)!) / 1000, ...(bad && { bad }) }
    const at = rows.findIndex((item) => item.kind === kind && item.name === name)
    if (at >= 0) rows[at] = row
    else rows.push(row)
  }
  for (const { name, external } of project.networks.filter((item) => services.some((service) => service.networks.includes(item.name)))) {
    if (findNetwork(now, name)) continue
    if (external) return fail(`network ${name} declared as external, but could not be found`)
    now = addNetwork(now, name, project.name)
    note('Network', name, 'Created')
  }
  for (const { name, external } of project.volumes.filter((item) => services.some((service) => service.mounts.some((mount) => mount.from === item.name)))) {
    if (findVolume(now, name)) continue
    if (external) return fail(`external volume "${name}" not found`)
    now = putVolume(now, newVolume(now, name, { project: project.name }))
    note('Volume', name, 'Created')
  }
  if (options.orphans) for (const item of containersOf(now, project.name).filter((c) => !project.services.some((service) => service.name === c.service))) {
    now = remove(stop(now, item.id), item.id)
    note('Container', item.name, 'Removed')
  }

  // Сначала создаются все контейнеры, и только потом их запускают по порядку: не дождались базу - api так и останется Created.
  const ids = new Map<string, string>()
  // Старые контейнеры гаснут все разом, поэтому ждут самого медленного, а не каждого по очереди.
  let quiet = now.now
  for (const service of services) {
    const name = nameFor(project, service)
    const print = printOf(service)
    const old = containersOf(now, project.name, service.name)[0]
    const same = old && old.config === print && old.imageId === findImage(now, service.image)?.id && !(options.recreate && (options.names.length === 0 || options.names.includes(service.name)))
    if (same) {
      ids.set(service.name, old.id)
      continue
    }
    let loose = service.loose
    let mounts = service.mounts
    if (old) {
      // Безымянные тома переезжают в новый контейнер: пропадают они только после down.
      const kept = old.mounts.filter((mount) => mount.kind === 'volume' && findVolume(now, mount.from)?.anonymous && !mounts.some((item) => item.to === mount.to))
      loose = loose.filter((to) => !kept.some((mount) => mount.to === to))
      mounts = [...mounts, ...kept]
      const gone = stop(now, old.id)
      quiet = Math.max(quiet, gone.now)
      now = remove({ ...gone, now: now.now }, old.id)
    }
    const spec: Spec = { image: service.image, name, cmd: service.cmd, entrypoint: service.entrypoint, env: service.env, ports: service.ports, mounts, loose, networks: service.networks, aliases: [service.name], restart: service.restart, memLimit: service.memLimit, init: service.init, health: service.health, project: project.name, service: service.name, config: print, ...(service.user && { user: service.user }), ...(service.workdir && { workdir: service.workdir }) }
    const made = create(now, spec)
    if ('error' in made) {
      note('Container', name, 'Error', true)
      return fail(`Error response from daemon: ${made.error}`)
    }
    now = made.m
    ids.set(service.name, made.id)
    note('Container', name, old ? 'Recreated' : 'Created')
  }
  now = { ...now, now: Math.max(now.now, quiet) }

  for (const service of services) {
    const name = nameFor(project, service)
    for (const [need, condition] of Object.entries(service.depends)) {
      const id = ids.get(need)
      const other = project.services.find((item) => item.name === need)!
      if (!id || condition !== 'service_healthy') continue
      if (!began.has(nameFor(project, other))) began.set(nameFor(project, other), now.now)
      const waited = waitFor(now, id, nameFor(project, other))
      now = waited.m
      note('Container', nameFor(project, other), waited.error ? 'Error' : 'Healthy', waited.error ? true : undefined)
      if (waited.error) return fail(`dependency failed to start: ${waited.error}`)
    }
    const id = ids.get(service.name)!
    const c = containerById(now, id)!
    if (c.state === 'running') {
      note('Container', name, 'Running')
      continue
    }
    now = { ...now, now: now.now + 200 }
    const { m: next, error } = launch(now, id)
    now = next
    if (error) {
      note('Container', name, 'Error', true)
      return fail(error.text.startsWith('тренажёр') ? error.text : `Error response from daemon: ${error.text}`)
    }
    note('Container', name, 'Started')
  }
  return { m: now, rows, text }
}

/** Остановить группой: Compose просит всех сразу и ждёт самого медленного. Первыми уходят те, от кого никто не зависит. */
export function stopAll(m: Machine, project: Project | null, list: Container[], status: string, then: (now: Machine, id: string) => Machine = (now) => now): { m: Machine; rows: Row[] } {
  let now = m
  let left = [...list]
  const rows: Row[] = []
  while (left.length > 0) {
    const needed = new Set(left.flatMap((c) => Object.keys(project?.services.find((item) => item.name === c.service)?.depends ?? {})))
    const free = left.filter((c) => !needed.has(c.service ?? ''))
    const wave = free.length > 0 ? free : left
    const start = now.now
    let end = start
    for (const c of wave) {
      const gone = stop({ ...now, now: start }, c.id)
      end = Math.max(end, gone.now)
      rows.push({ kind: 'Container', name: c.name, status, seconds: (gone.now - start) / 1000 })
      now = then({ ...gone, now: start }, c.id)
    }
    now = { ...now, now: end }
    left = left.filter((c) => !wave.includes(c))
  }
  return { m: now, rows }
}

export function down(m: Machine, project: Project, volumes: boolean): Outcome {
  const { m: stopped, rows } = stopAll(m, project, containersOf(m, project.name), 'Removed', (now, id) => remove(now, id, volumes))
  let now = stopped
  if (volumes) for (const { name } of project.volumes.filter((item) => !item.external)) {
    if (!findVolume(now, name)) continue
    now = dropVolume(now, name)
    rows.push({ kind: 'Volume', name, status: 'Removed', seconds: 0 })
  }
  for (const { name } of project.networks.filter((item) => !item.external)) {
    if (!findNetwork(now, name) || dockerOf(now).containers.some((item) => item.ips[name])) continue
    now = save({ ...now, now: now.now + 200 }, { networks: dockerOf(now).networks.filter((item) => item.name !== name) })
    rows.push({ kind: 'Network', name, status: 'Removed', seconds: 0.2 })
  }
  return { m: now, rows, text: '' }
}
