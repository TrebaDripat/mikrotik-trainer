import type { Opts } from '../args'
import { bytes } from '../fs'
import type { Ctx, Machine, Result } from '../types'
import { remove } from './engine'
import { pruneImages } from './images'
import { freeIp } from './net'
import { addNetwork, dockerOf, dropVolume, findContainer, findNetwork, findVolume, newVolume, patchContainer, putVolume, refuse, save, usersOf, weigh } from './state'
import { columns, hex, metric, short } from './text'
import type { Volume } from './types'

/** Тома, сети, место на диске и уборка. */

const YES = '-f'
/** Настоящий Docker ждал бы ответа y. Здесь согласие дают ключом: так его и пишут в скриптах. */
const ask = (what: string): Result => ({ out: `${what}\nAre you sure you want to continue? [y/N] \nтренажёр: на вопрос здесь не ответить, поэтому ничего не удалено. Согласие дают ключом ${YES}\n`, code: 1 })
const agreed = (opts: Opts) => opts.has('-f', '--force')
const total = (size: number) => `Total reclaimed space: ${metric(size, 4)}\n`

/** Сколько весит том: сама база занимает место, даже когда заказов нет. */
const volumeSize = (volume: Volume) => Object.values(volume.files).reduce((sum, text) => sum + bytes(text), 0) + (volume.files && Object.keys(volume.files).some((name) => name.endsWith('PG_VERSION')) ? 40_300_000 + (volume.orders ?? 0) * 220 : 0)

// ---------- тома ----------

export const volumeVerbs: Record<string, (ctx: Ctx, opts: Opts) => Result> = {
  ls: ({ m }, opts) => {
    const list = [...dockerOf(m).volumes].sort((a, b) => (a.name < b.name ? -1 : 1))
    return { out: opts.has('-q') ? list.map((item) => `${item.name}\n`).join('') : columns([['DRIVER', 'VOLUME NAME'], ...list.map((item) => ['local', item.name])]) }
  },
  create: ({ m }, opts) => {
    const name = opts.rest[0] ?? hex(`том ${dockerOf(m).nextId} ${m.now}`)
    return { m: findVolume(m, name) ? m : putVolume(m, newVolume(m, name, { anonymous: opts.rest[0] === undefined })), out: `${name}\n` }
  },
  rm: ({ m }, opts) => {
    let now = m
    let out = ''
    let err = ''
    for (const name of opts.rest) {
      const users = usersOf(now, name)
      if (!findVolume(now, name)) err += `Error response from daemon: get ${name}: no such volume\n`
      else if (users.length > 0) err += `Error response from daemon: remove ${name}: volume is in use - [${users.map((item) => item.id).join(', ')}]\n`
      else {
        now = dropVolume(now, name)
        out += `${name}\n`
      }
    }
    return { m: now, out, err, code: err ? 1 : 0 }
  },
  prune: ({ m }, opts) => {
    if (!agreed(opts)) return ask(`WARNING! This will remove ${opts.has('-a') ? 'all' : 'anonymous'} local volumes not used by at least one container.`)
    const done = pruneVolumes(m, opts.has('-a'))
    return { m: done.m, out: done.text + total(done.bytes) }
  },
}

function pruneVolumes(m: Machine, all: boolean): { m: Machine; text: string; bytes: number } {
  const gone = dockerOf(m).volumes.filter((item) => usersOf(m, item.name).length === 0 && (all || item.anonymous))
  return { m: gone.reduce((now, item) => dropVolume(now, item.name), m), text: gone.length > 0 ? `Deleted Volumes:\n${gone.map((item) => `${item.name}\n`).join('')}\n` : '', bytes: gone.reduce((sum, item) => sum + volumeSize(item), 0) }
}

// ---------- сети ----------

const BUILTIN = ['bridge', 'host', 'none']
const guests = (m: Machine, name: string) => dockerOf(m).containers.filter((item) => item.ips[name] !== undefined)

export const networkVerbs: Record<string, (ctx: Ctx, opts: Opts) => Result> = {
  ls: ({ m }, opts) => {
    const list = [...dockerOf(m).networks].sort((a, b) => (a.name < b.name ? -1 : 1))
    return { out: opts.has('-q') ? list.map((item) => `${short(item.id)}\n`).join('') : columns([['NETWORK ID', 'NAME', 'DRIVER', 'SCOPE'], ...list.map((item) => [short(item.id), item.name, item.driver, 'local'])]) }
  },
  create: ({ m }, opts) => {
    const [name = ''] = opts.rest
    if (findNetwork(m, name)) return refuse(`network with name ${name} already exists`)
    const next = addNetwork(m, name)
    return { m: next, out: `${findNetwork(next, name)!.id}\n` }
  },
  rm: ({ m }, opts) => {
    let now = m
    let out = ''
    let err = ''
    for (const name of opts.rest) {
      const network = findNetwork(now, name)
      const inside = network ? guests(now, network.name) : []
      if (!network) err += `Error response from daemon: network ${name} not found\n`
      else if (BUILTIN.includes(network.name)) err += `Error response from daemon: ${network.name} is a pre-defined network and cannot be removed\n`
      else if (inside.length > 0) err += `Error response from daemon: error while removing network: network ${network.name} has active endpoints (${inside.map((item) => `name:"${item.name}" id:"${short(item.id)}"`).join(', ')})\n`
      else {
        now = save(now, { networks: dockerOf(now).networks.filter((item) => item.id !== network.id) })
        out += `${name}\n`
      }
    }
    return { m: now, out, err, code: err ? 1 : 0 }
  },
  connect: ({ m }, opts) => {
    const [name = '', who = ''] = opts.rest
    const network = findNetwork(m, name)
    const c = findContainer(m, who)
    if (!network) return refuse(`network ${name} not found`)
    if (!c) return refuse(`No such container: ${who}`)
    if (c.networks.includes(network.name)) return refuse(`endpoint with name ${c.name} already exists in network ${network.name}`)
    return { m: patchContainer(m, c.id, { networks: [...c.networks, network.name], aliases: [...c.aliases, ...opts.all('--alias')], ips: c.state === 'running' ? { ...c.ips, [network.name]: freeIp(m, network) } : c.ips }) }
  },
  disconnect: ({ m }, opts) => {
    const [name = '', who = ''] = opts.rest
    const c = findContainer(m, who)
    if (!findNetwork(m, name)) return refuse(`network ${name} not found`)
    if (!c?.networks.includes(name)) return refuse(c ? `container ${c.id} is not connected to network ${name}` : `No such container: ${who}`)
    return { m: patchContainer(m, c.id, { networks: c.networks.filter((item) => item !== name), ips: Object.fromEntries(Object.entries(c.ips).filter(([key]) => key !== name)) }) }
  },
  prune: ({ m }, opts) => {
    if (!agreed(opts)) return ask('WARNING! This will remove all custom networks not used by at least one container.')
    const done = pruneNetworks(m)
    return { m: done.m, out: done.text }
  },
}

function pruneNetworks(m: Machine): { m: Machine; text: string } {
  const gone = dockerOf(m).networks.filter((item) => !BUILTIN.includes(item.name) && !dockerOf(m).containers.some((c) => c.networks.includes(item.name)))
  return { m: save(m, { networks: dockerOf(m).networks.filter((item) => !gone.includes(item)) }), text: gone.length > 0 ? `Deleted Networks:\n${gone.map((item) => `${item.name}\n`).join('')}\n` : '' }
}

// ---------- место и уборка ----------

/** Кэш сборки мы храним ключами, поэтому вес у него условный: по мегабайту на шаг. */
const cacheSize = (m: Machine) => dockerOf(m).cache.length * 1_140_000
const share = (part: number, all: number) => `${metric(part, 4)} (${all > 0 ? Math.floor((part / all) * 100) : 0}%)`

function pruneContainers(m: Machine): { m: Machine; text: string } {
  const gone = dockerOf(m).containers.filter((item) => item.state === 'exited' || item.state === 'created')
  return { m: gone.reduce((now, item) => remove(now, item.id), m), text: gone.length > 0 ? `Deleted Containers:\n${gone.map((item) => `${item.id}\n`).join('')}\n` : '' }
}

export function containerPrune({ m }: Ctx, opts: Opts): Result {
  if (!agreed(opts)) return ask('WARNING! This will remove all stopped containers.')
  const done = pruneContainers(m)
  return { m: done.m, out: done.text + total(0) }
}
export function imagePrune({ m }: Ctx, opts: Opts): Result {
  if (!agreed(opts)) return ask(`WARNING! This will remove all ${opts.has('-a') ? 'images without at least one container associated to them' : 'dangling images'}.`)
  const done = pruneImages(m, opts.has('-a'))
  return { m: done.m, out: done.text + total(done.bytes) }
}
export function cachePrune({ m }: Ctx, opts: Opts): Result {
  if (!agreed(opts)) return ask('WARNING! This will remove all dangling build cache.')
  return { m: save(m, { cache: [] }), out: `Total:\t${metric(cacheSize(m), 4)}\n` }
}

export const systemVerbs: Record<string, (ctx: Ctx, opts: Opts) => Result> = {
  df: ({ m }) => {
    const { images, containers, volumes, cache } = dockerOf(m)
    const used = images.filter((image) => containers.some((c) => c.imageId === image.id))
    const all = weigh(images)
    const busy = volumes.filter((item) => usersOf(m, item.name).length > 0)
    const sizes = { all: volumes.reduce((sum, item) => sum + volumeSize(item), 0), free: volumes.filter((item) => !busy.includes(item)).reduce((sum, item) => sum + volumeSize(item), 0) }
    const layer = (list: typeof containers) => list.reduce((sum, c) => sum + 4096 + Object.values(c.files).reduce((size, text) => size + bytes(text), 0), 0)
    const live = containers.filter((c) => c.state === 'running')
    return {
      out: columns([
        ['TYPE', 'TOTAL', 'ACTIVE', 'SIZE', 'RECLAIMABLE'],
        ['Images', String(images.length), String(used.length), metric(all, 4), share(all - weigh(used), all)],
        ['Containers', String(containers.length), String(live.length), metric(layer(containers), 4), share(layer(containers) - layer(live), layer(containers))],
        ['Local Volumes', String(volumes.length), String(busy.length), metric(sizes.all, 4), share(sizes.free, sizes.all)],
        ['Build Cache', String(cache.length), '0', metric(cacheSize(m), 4), metric(cacheSize(m), 4)],
      ]),
    }
  },
  prune: ({ m }, opts) => {
    const volumes = opts.has('--volumes')
    if (!agreed(opts)) return ask(`WARNING! This will remove:\n  - all stopped containers\n  - all networks not used by at least one container\n${volumes ? '  - all anonymous volumes not used by at least one container\n' : ''}  - all ${opts.has('-a') ? 'images without at least one container associated to them' : 'dangling images'}\n  - ${opts.has('-a') ? 'all build cache' : 'unused build cache'}\n`)
    const containers = pruneContainers(m)
    const networks = pruneNetworks(containers.m)
    const store = volumes ? pruneVolumes(networks.m, false) : { m: networks.m, text: '', bytes: 0 }
    const images = pruneImages(store.m, opts.has('-a'))
    const { cache } = dockerOf(m)
    return { m: save(images.m, { cache: [] }), out: `${containers.text}${networks.text}${store.text}${images.text}${cache.length > 0 ? `Deleted build cache objects:\n${cache.slice(0, 6).map((key) => `${key.slice(0, 25)}\n`).join('')}\n` : ''}${total(store.bytes + images.bytes + cacheSize(m))}` }
  },
}
