import type { Opts } from '../args'
import type { Ctx, Machine, Result } from '../types'
import { gatewayOf } from './net'
import { dockerOf, findContainer, findImage, findNetwork, findVolume, imageOf, VOLUMES } from './state'
import { fill, isBroken } from './template'
import { hex, moment } from './text'
import type { Container, Image, Network, Volume } from './types'

/** docker inspect: всё, что известно, одним JSON. Ключи и порядок как у настоящего, лишнего не выдумываем. */

const NEVER = '0001-01-01T00:00:00Z'
const stamp = (at: number) => (at === 0 ? NEVER : moment(at))
/** Адрес карты случайный: вторая цифра говорит, что его выдал не завод. */
const mac = (id: string, network: string) => `${hex(`карта ${id} ${network}`, 1)}a:${hex(`карта ${id} ${network} хвост`, 10).match(/../g)!.join(':')}`
const envList = (env: Record<string, string>) => Object.entries(env).map(([name, value]) => `${name}=${value}`)

function containerJson(m: Machine, c: Container) {
  const bound = (port: Container['ports'][number]) => (port.ip === '0.0.0.0' ? [{ HostIp: '0.0.0.0', HostPort: String(port.host) }, { HostIp: '::', HostPort: String(port.host) }] : [{ HostIp: port.ip, HostPort: String(port.host) }])
  const live = c.state === 'running'
  const entry = imageOf(m, c)?.entrypoint ?? []
  const own = entry.length > 0 && entry.every((word, index) => c.argv[index] === word)
  return {
    Id: c.id,
    Created: stamp(c.created),
    Path: c.argv[0] ?? '',
    Args: c.argv.slice(1),
    State: { Status: c.state, Running: live, Paused: false, Restarting: c.state === 'restarting', OOMKilled: c.oom, Dead: false, Pid: c.pid ?? 0, ExitCode: c.exitCode, Error: '', StartedAt: stamp(c.started), FinishedAt: stamp(c.finished), ...(c.healthcheck && { Health: { Status: c.health === 'none' ? 'unhealthy' : c.health, FailingStreak: c.sickSince === null ? 0 : Math.max(1, Math.floor((m.now - c.sickSince) / (c.healthcheck.interval * 1000)) + 1) } }) },
    Image: `sha256:${c.imageId}`,
    Name: `/${c.name}`,
    RestartCount: c.restarts,
    HostConfig: { Binds: c.mounts.filter((mount) => mount.kind === 'bind').map((mount) => `${mount.from}:${mount.to}${mount.readonly ? ':ro' : ''}`), NetworkMode: c.networks[0] ?? 'bridge', PortBindings: Object.fromEntries(c.ports.map((port) => [`${port.inner}/tcp`, [{ HostIp: port.ip === '0.0.0.0' ? '' : port.ip, HostPort: String(port.host) }]])), RestartPolicy: { Name: c.restart, MaximumRetryCount: 0 }, AutoRemove: c.autoRemove, Memory: Math.round(c.memLimit * 1024 ** 2), Init: c.init || null },
    Mounts: c.mounts.map((mount) => (mount.kind === 'volume' ? { Type: 'volume', Name: mount.from, Source: `${VOLUMES}/${mount.from}/_data`, Destination: mount.to, Driver: 'local', Mode: 'z', RW: !mount.readonly, Propagation: '' } : { Type: 'bind', Source: mount.from, Destination: mount.to, Mode: mount.readonly ? 'ro' : '', RW: !mount.readonly, Propagation: 'rprivate' })),
    Config: { Hostname: c.id.slice(0, 12), User: c.user, ExposedPorts: Object.fromEntries(c.exposed.map((port) => [`${port}/tcp`, {}])), Env: envList(c.env), Cmd: own ? c.argv.slice(entry.length) : c.argv, Image: c.image, WorkingDir: c.workdir, Entrypoint: own ? entry : null, Labels: c.project ? { 'com.docker.compose.project': c.project, 'com.docker.compose.service': c.service } : {}, ...(c.healthcheck && { Healthcheck: { Test: c.healthcheck.test[0] === 'sh' ? ['CMD-SHELL', c.healthcheck.test[2]] : ['CMD', ...c.healthcheck.test], Interval: c.healthcheck.interval * 1e9, Retries: c.healthcheck.retries } }) },
    NetworkSettings: {
      Ports: live ? Object.fromEntries([...new Set([...c.exposed, ...c.ports.map((port) => port.inner)])].map((port) => [`${port}/tcp`, c.ports.some((item) => item.inner === port) ? c.ports.filter((item) => item.inner === port).flatMap(bound) : null])) : {},
      Networks: Object.fromEntries(c.networks.map((name) => {
        const network = findNetwork(m, name)
        const ip = c.ips[name] ?? ''
        return [name, { Aliases: c.aliases, NetworkID: network?.id ?? '', Gateway: ip && network ? gatewayOf(network) : '', IPAddress: ip, IPPrefixLen: ip ? 16 : 0, MacAddress: ip ? mac(c.id, name) : '', DNSNames: name === 'bridge' ? null : [c.name, ...c.aliases, c.id.slice(0, 12)] }]
      })),
    },
  }
}

const imageJson = (image: Image) => ({
  Id: `sha256:${image.id}`,
  RepoTags: image.tags,
  RepoDigests: image.tags.map((tag) => `${tag.replace(/:[^/:]+$/, '')}@sha256:${image.id}`),
  Created: stamp(image.created),
  Config: { User: image.user, ExposedPorts: Object.fromEntries(image.expose.map((port) => [`${port}/tcp`, {}])), Env: envList(image.env), Entrypoint: image.entrypoint.length > 0 ? image.entrypoint : null, Cmd: image.cmd, WorkingDir: image.workdir, Volumes: image.volumes.length > 0 ? Object.fromEntries(image.volumes.map((path) => [path, {}])) : null },
  Architecture: 'amd64',
  Os: 'linux',
  Size: image.layers.reduce((sum, layer) => sum + layer.packed, 0),
  RootFS: { Type: 'layers', Layers: image.layers.filter((layer) => layer.size > 0).map((layer) => `sha256:${layer.id}`) },
})

const networkJson = (m: Machine, network: Network) => ({
  Name: network.name,
  Id: network.id,
  Created: stamp(network.created || m.boot),
  Scope: 'local',
  Driver: network.driver,
  IPAM: { Driver: 'default', Config: network.subnet ? [{ Subnet: network.subnet, Gateway: gatewayOf(network) }] : [] },
  Internal: false,
  Containers: Object.fromEntries(dockerOf(m).containers.filter((c) => c.ips[network.name]).map((c) => [c.id, { Name: c.name, EndpointID: hex(`дверь ${c.id}`), MacAddress: mac(c.id, network.name), IPv4Address: `${c.ips[network.name]}/16`, IPv6Address: '' }])),
  Labels: network.project ? { 'com.docker.compose.project': network.project } : {},
})
const volumeJson = (volume: Volume) => ({ CreatedAt: stamp(volume.created), Driver: 'local', Labels: volume.project ? { 'com.docker.compose.project': volume.project } : volume.anonymous ? { 'com.docker.volume.anonymous': '' } : null, Mountpoint: `${VOLUMES}/${volume.name}/_data`, Name: volume.name, Options: null, Scope: 'local' })

type Kind = 'any' | 'image' | 'volume' | 'network'
function lookUp(m: Machine, ref: string, kind: Kind): object | null {
  const c = kind === 'any' ? findContainer(m, ref) : undefined
  if (c) return containerJson(m, c)
  const image = kind === 'any' || kind === 'image' ? findImage(m, ref) : undefined
  if (image) return imageJson(image)
  const network = kind === 'any' || kind === 'network' ? findNetwork(m, ref) : undefined
  if (network) return networkJson(m, network)
  const volume = kind === 'any' || kind === 'volume' ? findVolume(m, ref) : undefined
  return volume ? volumeJson(volume) : null
}

const LOST: Record<Kind, (ref: string) => string> = {
  any: (ref) => `error: no such object: ${ref}`,
  image: (ref) => `Error response from daemon: No such image: ${ref}`,
  volume: (ref) => `Error response from daemon: get ${ref}: no such volume`,
  network: (ref) => `Error response from daemon: network ${ref} not found`,
}

export const inspect =
  (kind: Kind) =>
  ({ m }: Ctx, opts: Opts): Result => {
    const found = opts.rest.map((ref) => ({ ref, data: lookUp(m, ref, kind) }))
    const data = found.flatMap((item) => (item.data ? [item.data] : []))
    const err = found.flatMap((item) => (item.data ? [] : [`${LOST[kind](item.ref)}\n`])).join('')
    const format = opts.get('-f', '--format')
    if (format === undefined) return { out: `${data.length === 0 ? '[]' : JSON.stringify(data, null, 4)}\n`, err, code: err ? 1 : 0 }
    const text = fill(format, data)
    return isBroken(text) ? { err: `\n${text.broken}\n`, code: 1 } : { out: text, err, code: err ? 1 : 0 }
  }
