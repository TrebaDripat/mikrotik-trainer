import { find, isError, parentOf, textOf, treeOf } from '../fs'
import type { Disk, FsNode, Machine, User } from '../types'
import { containerById, findVolume, imageOf, patchContainer, putVolume } from './state'
import { short } from './text'
import type { Container, Mount } from './types'

/**
 * Комната: как всё выглядит изнутри контейнера. Для команд это обычный учебный сервер, только диск у него свой:
 * файлы образа, поверх них то, что контейнер поменял сам, и поверх всего - тома и папки сервера.
 */

const BARE = ['/bin', '/dev', '/etc', '/home', '/lib', '/media', '/mnt', '/opt', '/proc', '/root', '/run', '/sbin', '/srv', '/sys', '/tmp', '/usr', '/usr/bin', '/usr/local', '/usr/local/bin', '/usr/share', '/var', '/var/lib', '/var/log']

const folder = (mtime: number, mode = 0o755): FsNode => ({ kind: 'dir', mode, owner: 'root', group: 'root', mtime })

/** Положить запись вместе с недостающими папками над ней. */
function lay(disk: Disk, path: string, node: FsNode) {
  for (let at = parentOf(path); !disk[at]; at = parentOf(at)) disk[at] = folder(node.mtime)
  disk[path] = node
}

export function diskOf(files: Record<string, string>, at: number): Disk {
  const disk: Disk = { '/': folder(at) }
  for (const path of BARE) disk[path] = folder(at, path === '/tmp' ? 0o1777 : path === '/root' ? 0o700 : 0o755)
  for (const [key, text] of Object.entries(files)) {
    const path = key.replace(/\/$/, '') || '/'
    const db = path.startsWith('/var/lib/postgresql/')
    const look = db ? { owner: 'postgres', group: 'postgres', mtime: at } : { owner: 'root', group: 'root', mtime: at }
    lay(disk, path, key.endsWith('/') ? { kind: 'dir', mode: db ? 0o700 : 0o755, ...look } : { kind: 'file', text, mode: db ? 0o600 : /\/bin\/|\.sh$/.test(path) ? 0o755 : 0o644, ...look })
  }
  return disk
}

/** Добавить в комнату файлы от имени root: так ведут себя pip и apt. */
export function withEntries(m: Machine, files: Record<string, string>): Machine {
  const disk = { ...m.disk }
  for (const [key, text] of Object.entries(files)) {
    const path = key.replace(/\/$/, '')
    lay(disk, path, key.endsWith('/') ? folder(m.now) : { kind: 'file', text, mode: /\/bin\//.test(path) ? 0o755 : 0o644, owner: 'root', group: 'root', mtime: m.now })
  }
  return { ...m, disk }
}

export function usersIn(passwd: string): Record<string, User> {
  const users: Record<string, User> = {}
  for (const line of passwd.split('\n')) {
    const [name = '', , uid, gid, , home = '/', shell = '/bin/sh'] = line.split(':')
    if (name && uid !== undefined) users[name] = { uid: Number(uid), groups: [gid === '0' ? 'root' : name], home, shell, sudo: false }
  }
  return users.root ? users : { root: { uid: 0, groups: ['root'], home: '/root', shell: '/bin/sh', sudo: false }, ...users }
}

/** USER 10001 годится и без записи в /etc/passwd: ядру хватает номера. Имя же обязано там быть. */
export function whoIs(users: Record<string, User>, spec: string): { name: string; user: User } | null {
  const [who = '', group] = (spec || 'root').split(':')
  if (users[who]) return { name: who, user: users[who] }
  if (!/^\d+$/.test(who)) return null
  const known = Object.entries(users).find(([, user]) => user.uid === Number(who))
  return known ? { name: known[0], user: known[1] } : { name: who, user: { uid: Number(who), groups: [group ?? 'root'], home: '/', shell: '/bin/sh', sudo: false } }
}

/** Права на папку сервера сверяют по номерам, а имена у контейнера свои. */
function translate(node: FsNode, from: Record<string, User>, to: Record<string, User>): FsNode {
  const uid = from[node.owner]?.uid ?? (Number(node.owner) || 0)
  const owner = Object.entries(to).find(([, user]) => user.uid === uid)?.[0] ?? String(uid)
  return { ...node, owner, group: node.group === 'root' ? 'root' : owner }
}

/** Том или папка сервера закрывают собой то, что лежало на этом месте в образе. */
function cover(m: Machine, disk: Disk, mount: Mount, users: Record<string, User>, at: number) {
  for (const path of treeOf(disk, mount.to)) delete disk[path]
  if (mount.kind === 'volume') {
    lay(disk, mount.to, folder(at))
    for (const [name, text] of Object.entries(findVolume(m, mount.from)?.files ?? {})) Object.assign(disk, Object.fromEntries(Object.entries(diskOf({ [`${mount.to}/${name}`]: text }, at)).filter(([path]) => path.startsWith(`${mount.to}/`))))
    return
  }
  const found = find(m, mount.from, 'root')
  if (isError(found)) return lay(disk, mount.to, folder(at))
  for (const path of treeOf(m.disk, found.path)) lay(disk, mount.to + path.slice(found.path.length), translate(m.disk[path]!, m.users, users))
}

/** Окружение программы внутри: сначала то, что дал Docker, потом переменные образа и свои. */
export const envInside = (c: Container, home = '/root'): Record<string, string> => ({ PATH: c.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', HOSTNAME: short(c.id), ...c.env, HOME: home })

export interface View {
  user: string
  env: Record<string, string>
  cwd: string
}

/** Учебный сервер, каким он виден из комнаты: чужих процессов, служб и людей нет. */
export function roomOf(m: Machine, disk: Disk, users: Record<string, User>, { user, env, cwd }: View): Machine {
  return { ...m, host: env.HOSTNAME ?? 'buildkitsandbox', user, cwd, oldCwd: cwd, vars: env, exported: Object.keys(env), users, disk, procs: [], units: {}, journal: [], packages: {}, crontabs: {}, dns: {}, docker: null, repos: {}, forge: null, kube: null }
}

export function filesOf(m: Machine, c: Container): Record<string, string> {
  const own = Object.entries(imageOf(m, c)?.files ?? {}).filter(([path]) => !c.gone.some((gone) => path === gone || path.startsWith(`${gone}/`)))
  return { ...Object.fromEntries(own), ...c.files }
}

/** Файлы, которые кладёт внутрь сам Docker. В своей сети имена соседей знает его DNS, 127.0.0.11. */
const given = (c: Container): Record<string, string> => ({
  '/.dockerenv': '',
  '/etc/hostname': `${short(c.id)}\n`,
  '/etc/hosts': `127.0.0.1\tlocalhost\n::1\tlocalhost ip6-localhost ip6-loopback\n${Object.values(c.ips).map((ip) => `${ip}\t${short(c.id)}\n`).join('')}`,
  '/etc/resolv.conf': c.networks.some((name) => name !== 'bridge' && name !== 'host') ? 'nameserver 127.0.0.11\noptions ndots:0\n' : 'nameserver 10.0.0.1\n',
})

/** Комната работающего или остановленного контейнера. null - пользователя с таким именем внутри нет. */
export function innerOf(m: Machine, c: Container, spec = c.user, cwd = c.workdir, extra: Record<string, string> = {}): Machine | null {
  const files = filesOf(m, c)
  const users = usersIn(files['/etc/passwd'] ?? '')
  const who = whoIs(users, spec)
  if (!who) return null
  const all = { ...users, [who.name]: who.user }
  const disk = diskOf(files, c.created)
  for (const mount of [...c.mounts].sort((a, b) => a.to.length - b.to.length)) cover(m, disk, mount, all, c.created)
  for (const [path, text] of Object.entries(given(c))) lay(disk, path, { kind: 'file', text, mode: 0o644, owner: 'root', group: 'root', mtime: c.created })
  return roomOf(m, disk, all, { user: who.name, env: { ...envInside(c, who.user.home), ...extra }, cwd })
}

const mountAt = (c: Container, path: string) => c.mounts.filter((mount) => path === mount.to || path.startsWith(`${mount.to}/`)).sort((a, b) => b.to.length - a.to.length)[0]
const hostPath = (mount: Mount, path: string) => mount.from + path.slice(mount.to.length)

/** Один файл изнутри, без постройки всей комнаты. null - такого нет. */
export function readInside(m: Machine, c: Container, path: string): string | null {
  const mount = mountAt(c, path)
  if (mount?.kind === 'volume') return findVolume(m, mount.from)?.files[path.slice(mount.to.length + 1)] ?? null
  if (mount) return m.disk[hostPath(mount, path)] ? textOf(m, hostPath(mount, path)) : null
  return filesOf(m, c)[path] ?? null
}

/** Записать или удалить (text: null) файл изнутри: в том, в папку сервера или в сам контейнер. Папка - путь с чертой на конце. */
export function writeInside(m: Machine, id: string, path: string, text: string | null, owner = 'root'): Machine {
  const c = containerById(m, id)!
  const mount = mountAt(c, path)
  const bare = path.replace(/\/$/, '')
  if (!mount) {
    const files = Object.fromEntries(Object.entries(c.files).filter(([name]) => text !== null || (name !== bare && !name.startsWith(`${bare}/`))))
    return patchContainer(m, id, text === null ? { files, gone: [...c.gone, bare] } : { files: { ...files, [path]: text } })
  }
  if (mount.kind === 'volume') {
    const volume = findVolume(m, mount.from)!
    const inner = bare.slice(mount.to.length + 1)
    const files = Object.fromEntries(Object.entries(volume.files).filter(([name]) => text !== null || (name !== inner && !name.startsWith(`${inner}/`))))
    return putVolume(m, { ...volume, files: text === null ? files : { ...files, [path.slice(mount.to.length + 1)]: text } })
  }
  const at = hostPath(mount, bare)
  if (text === null) return { ...m, disk: Object.fromEntries(Object.entries(m.disk).filter(([name]) => name !== at && !name.startsWith(`${at}/`))) }
  const disk = { ...m.disk }
  const old = disk[at]
  lay(disk, at, path.endsWith('/') ? { ...folder(m.now), owner, group: owner } : { kind: 'file', text, mode: old?.mode ?? 0o644, owner: old?.owner ?? owner, group: old?.group ?? owner, mtime: m.now })
  return { ...m, disk }
}

/** Перенести в контейнер то, что команда поменяла на диске комнаты. Строка - путь, который смонтирован только для чтения. */
export function keepChanges(m: Machine, id: string, before: Disk, after: Disk, user: string): Machine | string {
  let now = m
  const c = containerById(m, id)!
  const put = (path: string, text: string | null) => {
    if (mountAt(c, path)?.readonly) return path
    now = writeInside(now, id, path, text, user)
    return null
  }
  for (const [path, node] of Object.entries(after)) {
    const old = before[path]
    if (old === node || (old && node.kind === 'dir')) continue
    const locked = put(node.kind === 'dir' ? `${path}/` : path, node.kind === 'file' ? node.text : '')
    if (locked) return locked
  }
  const lost = Object.keys(before).filter((path) => !after[path])
  for (const path of lost.filter((item) => !lost.includes(parentOf(item)))) {
    const locked = put(path, null)
    if (locked) return locked
  }
  return now
}
