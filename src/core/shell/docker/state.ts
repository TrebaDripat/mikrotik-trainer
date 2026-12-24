import type { Disk, Machine, Result } from '../types'
import { parentOf } from '../fs'
import { hex, short } from './text'
import type { Container, DockerState, Image, Network, Volume } from './types'

/** Чтение и запись состояния Docker: найти, положить, убрать. */

const builtin = (name: string, driver: Network['driver'], subnet: string): Network => ({ id: hex(`сеть ${name}`), name, driver, subnet, created: 0 })

const FRESH: DockerState = {
  images: [],
  containers: [],
  volumes: [],
  networks: [builtin('bridge', 'bridge', '172.17.0.0/16'), builtin('host', 'host', ''), builtin('none', 'null', '')],
  cache: [],
  nextId: 1,
  daemon: null,
}
export const dockerOf = (m: Machine): DockerState => m.docker ?? FRESH

/** Место под образы: каждый слой и сжатым, и распакованным, общий для двух образов - один раз. */
export function weigh(images: Image[]): number {
  const layers = new Map(images.flatMap((image) => image.layers.map((layer) => [layer.id, layer.size + layer.packed] as const)))
  return [...layers.values()].reduce((sum, size) => sum + size, 0)
}

/** Новое состояние. Образы лежат на том же диске, что и всё остальное, поэтому df их видит. */
export function save(m: Machine, patch: Partial<DockerState>): Machine {
  const before = dockerOf(m)
  return { ...m, docker: { ...before, ...patch }, diskBase: patch.images ? m.diskBase + weigh(patch.images) - weigh(before.images) : m.diskBase }
}

/** Ошибка самого Docker: команда дошла до него, и он отказал. */
export const refuse = (text: string, code = 1): Result => ({ err: `Error response from daemon: ${text}\n`, code })

// ---------- контейнеры ----------

/** По имени, по номеру или по его началу. */
export const findContainer = (m: Machine, ref: string): Container | undefined => {
  const list = dockerOf(m).containers
  return list.find((item) => item.name === ref || item.id === ref) ?? (/^[0-9a-f]+$/.test(ref) ? list.find((item) => item.id.startsWith(ref)) : undefined)
}
export const containerById = (m: Machine, id: string) => dockerOf(m).containers.find((item) => item.id === id)

export const patchContainer = (m: Machine, id: string, patch: Partial<Container>): Machine => save(m, { containers: dockerOf(m).containers.map((item) => (item.id === id ? { ...item, ...patch } : item)) })

/** Сколько строк журнала помним у одного контейнера. */
const LOG = 400
export function writeLog(m: Machine, id: string, lines: { text: string; err: boolean }[], at = m.now): Machine {
  const container = containerById(m, id)
  return !container || lines.length === 0 ? m : patchContainer(m, id, { log: [...container.log, ...lines.map((line) => ({ at, ...line }))].slice(-LOG) })
}

// ---------- образы ----------

/** nginx - это nginx:latest, docker.io/library/nginx:1.30 - это nginx:1.30. */
export function fullRef(ref: string): string {
  const plain = ref.replace(/^docker\.io\/(library\/)?/, '').replace(/@sha256:.*$/, '')
  return /:[^/]+$/.test(plain) ? plain : `${plain}:latest`
}
export const splitRef = (ref: string): [string, string] => {
  const full = fullRef(ref)
  const cut = full.lastIndexOf(':')
  return [full.slice(0, cut), full.slice(cut + 1)]
}
/** Имя вместе с реестром: так его пишут сборка и ошибки. */
export const longRef = (ref: string) => {
  const full = fullRef(ref)
  const [first = ''] = full.split('/')
  return full.includes('/') && /[.:]/.test(first) ? full : `docker.io/${full.includes('/') ? '' : 'library/'}${full}`
}
export function findImage(m: Machine, ref: string): Image | undefined {
  const { images } = dockerOf(m)
  const id = ref.replace(/^sha256:/, '')
  return images.find((image) => image.tags.includes(fullRef(ref))) ?? (/^[0-9a-f]{4,64}$/.test(id) ? images.find((image) => image.id.startsWith(id)) : undefined)
}
export const imageOf = (m: Machine, container: Container): Image | undefined => dockerOf(m).images.find((image) => image.id === container.imageId)

/** Положить образ под именем. Прежний хозяин имени остаётся на диске безымянным. */
export function putImage(m: Machine, image: Image): Machine {
  const { images } = dockerOf(m)
  const others = images.filter((item) => item.id !== image.id).map((item) => ({ ...item, tags: item.tags.filter((tag) => !image.tags.includes(tag)) }))
  const old = images.find((item) => item.id === image.id)
  return save(m, { images: [...others, { ...image, tags: [...new Set([...(old?.tags ?? []), ...image.tags])] }] })
}

/** Как образ назван в docker ps: имя, пока оно ещё указывает на тот же образ, иначе номер. */
export const imageName = (m: Machine, container: Container) => (findImage(m, container.image)?.id === container.imageId ? container.image : short(container.imageId))

// ---------- тома ----------

export const VOLUMES = '/var/lib/docker/volumes'
export const findVolume = (m: Machine, name: string) => dockerOf(m).volumes.find((item) => item.name === name)

const withoutTree = (disk: Disk, root: string): Disk => Object.fromEntries(Object.entries(disk).filter(([path]) => path !== root && !path.startsWith(`${root}/`)))

/** Том - это папка на сервере. Держим её видимой: sudo ls /var/lib/docker/volumes честно покажет то, что внутри. */
export function putVolume(m: Machine, volume: Volume): Machine {
  const root = `${VOLUMES}/${volume.name}`
  const look = { owner: 'root', group: 'root', mtime: volume.created }
  const disk = withoutTree(m.disk, root)
  const folder = (path: string) => {
    if (disk[path]) return
    folder(parentOf(path))
    disk[path] = { kind: 'dir', mode: path === VOLUMES ? 0o701 : 0o755, ...look }
  }
  folder(`${root}/_data`)
  for (const [name, text] of Object.entries(volume.files)) {
    const path = `${root}/_data/${name}`
    if (name.endsWith('/')) folder(path.slice(0, -1))
    else {
      folder(parentOf(path))
      disk[path] = { kind: 'file', text, mode: 0o600, ...look, mtime: m.now }
    }
  }
  const { volumes } = dockerOf(m)
  return save({ ...m, disk }, { volumes: volumes.some((item) => item.name === volume.name) ? volumes.map((item) => (item.name === volume.name ? volume : item)) : [...volumes, volume] })
}
export const dropVolume = (m: Machine, name: string): Machine => save({ ...m, disk: withoutTree(m.disk, `${VOLUMES}/${name}`) }, { volumes: dockerOf(m).volumes.filter((item) => item.name !== name) })
export const newVolume = (m: Machine, name: string, more: Partial<Volume> = {}): Volume => ({ name, created: m.now, files: {}, anonymous: false, ...more })
export const usersOf = (m: Machine, volume: string) => dockerOf(m).containers.filter((item) => item.mounts.some((mount) => mount.kind === 'volume' && mount.from === volume))

// ---------- сети ----------

export const findNetwork = (m: Machine, ref: string) => dockerOf(m).networks.find((item) => item.name === ref || item.id === ref || (ref.length > 3 && item.id.startsWith(ref)))
/** Своя сеть получает первый свободный диапазон: 172.18, 172.19 и дальше. */
export function addNetwork(m: Machine, name: string, project?: string): Machine {
  const d = dockerOf(m)
  let second = 18
  while (d.networks.some((item) => item.subnet.startsWith(`172.${second}.`))) second++
  const network: Network = { id: hex(`сеть ${name} ${d.nextId}`), name, driver: 'bridge', subnet: `172.${second}.0.0/16`, created: m.now, ...(project && { project }) }
  return save(m, { networks: [...d.networks, network], nextId: d.nextId + 1 })
}
