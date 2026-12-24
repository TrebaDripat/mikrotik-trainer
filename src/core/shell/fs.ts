import type { DirNode, Disk, FileNode, FsNode, Machine } from './types'

/** Ошибки файловой системы теми же словами, что и у ядра. */
export const FS_TEXT = {
  ENOENT: 'No such file or directory',
  EACCES: 'Permission denied',
  EPERM: 'Operation not permitted',
  EISDIR: 'Is a directory',
  ENOTDIR: 'Not a directory',
  EEXIST: 'File exists',
  ENOTEMPTY: 'Directory not empty',
  ENOSPC: 'No space left on device',
  ELOOP: 'Too many levels of symbolic links',
} as const
export type FsError = keyof typeof FS_TEXT

export const isError = (value: unknown): value is FsError => typeof value === 'string' && value in FS_TEXT

const encoder = new TextEncoder()
export const bytes = (text: string) => encoder.encode(text).length
export const sizeOf = (node: FsNode) => (node.kind === 'file' ? (node.size ?? bytes(node.text)) : node.kind === 'dir' ? 4096 : bytes(node.to))
/** Место на диске занимают блоками по 4 КБ. */
export const blocksOf = (node: FsNode) => (node.kind === 'link' ? 0 : Math.ceil(sizeOf(node) / 4096) * 4096)

export const parentOf = (path: string) => (path === '/' ? '/' : path.slice(0, path.lastIndexOf('/')) || '/')
export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)
export const join = (dir: string, name: string) => (dir === '/' ? `/${name}` : `${dir}/${name}`)

export const homeOf = (m: Machine, user = m.user) => m.users[user]?.home ?? '/'

/** Полный путь: от текущей папки, без «.», «..» и лишних черт. */
export function absolute(m: Machine, path: string, cwd = m.cwd): string {
  const parts: string[] = []
  for (const part of (path.startsWith('/') ? path : `${cwd}/${path}`).split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return `/${parts.join('/')}`
}

/** Права пользователя на саму запись, без оглядки на папки над ней. */
export function allowed(m: Machine, user: string, node: FsNode, need: 'r' | 'w' | 'x'): boolean {
  if (user === 'root') return need !== 'x' || node.kind === 'dir' || (node.mode & 0o111) !== 0
  const shift = node.owner === user ? 6 : m.users[user]?.groups.includes(node.group) ? 3 : 0
  const bit = need === 'r' ? 4 : need === 'w' ? 2 : 1
  return ((node.mode >> shift) & bit) !== 0
}

export interface Found {
  path: string
  node: FsNode
}

/** Найти запись, пройдя по папкам и ссылкам. follow: false - саму последнюю ссылку не раскрывать. */
export function find(m: Machine, path: string, user: string, follow = true): Found | FsError {
  let rest = absolute(m, path).split('/').filter(Boolean)
  let at = '/'
  let hops = 0
  while (rest.length > 0) {
    const dir = m.disk[at]
    if (!dir) return 'ENOENT'
    if (dir.kind !== 'dir') return 'ENOTDIR'
    if (!allowed(m, user, dir, 'x')) return 'EACCES'
    const [name = '', ...left] = rest
    const next = join(at, name)
    const node = m.disk[next]
    if (!node) return 'ENOENT'
    if (node.kind === 'link' && (follow || left.length > 0)) {
      if (++hops > 20) return 'ELOOP'
      const target = absolute(m, node.to, at)
      rest = [...target.split('/').filter(Boolean), ...left]
      at = '/'
      continue
    }
    at = next
    rest = left
  }
  const node = m.disk[at]
  return node ? { path: at, node } : 'ENOENT'
}

export const exists = (m: Machine, path: string) => !isError(find(m, path, 'root'))

/** Имена внутри папки. Порядок как при LANG=C.UTF-8, с которым живут серверы: сначала точки, потом большие буквы. */
export function childrenOf(disk: Disk, dir: string): string[] {
  const prefix = dir === '/' ? '/' : `${dir}/`
  return Object.keys(disk)
    .filter((path) => path !== '/' && path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
    .map((path) => path.slice(prefix.length))
    .sort()
}

export const treeOf = (disk: Disk, root: string): string[] => Object.keys(disk).filter((path) => path === root || path.startsWith(root === '/' ? '/' : `${root}/`))

export function readFile(m: Machine, path: string, user: string): FileNode | FsError {
  const found = find(m, path, user)
  if (isError(found)) return found
  if (found.node.kind === 'dir') return 'EISDIR'
  if (!allowed(m, user, found.node, 'r')) return 'EACCES'
  return found.node as FileNode
}

/** Текст файла от имени root; пустая строка, если файла нет. Для программ и проверок. */
export const textOf = (m: Machine, path: string): string => {
  const node = readFile(m, path, 'root')
  return isError(node) ? '' : node.text
}

/** Занято на диске, вместе с удалёнными файлами, которые ещё держит открытыми какая-то программа. */
export const usedSpace = (m: Machine): number =>
  m.diskBase + Object.values(m.disk).reduce((sum, node) => sum + blocksOf(node), 0) + m.procs.flatMap((proc) => proc.open ?? []).reduce((sum, file) => sum + (file.deleted ? file.size : 0), 0)
export const freeSpace = (m: Machine): number => Math.max(0, m.diskSize - usedSpace(m))

const put = (m: Machine, path: string, node: FsNode): Machine => ({ ...m, disk: { ...m.disk, [path]: node } })
/** Папка меняется, когда в ней что-то появилось или пропало. */
const touchDir = (m: Machine, path: string): Machine => {
  const dir = m.disk[path]
  return dir?.kind === 'dir' ? put(m, path, { ...dir, mtime: m.now }) : m
}

export const groupOf = (m: Machine, user: string) => m.users[user]?.groups[0] ?? user

/** Где появится новая запись: папка есть и в неё можно писать. */
function spot(m: Machine, path: string, user: string): string | FsError {
  const full = absolute(m, path)
  const dir = find(m, parentOf(full), user)
  if (isError(dir)) return dir
  if (dir.node.kind !== 'dir') return 'ENOTDIR'
  if (!allowed(m, user, dir.node, 'w') || !allowed(m, user, dir.node, 'x')) return 'EACCES'
  return join(dir.path, nameOf(full))
}

/** size - настоящий размер, если text показывает только часть. */
export function writeFile(m: Machine, path: string, text: string, user: string, append = false, size?: number): Machine | FsError {
  const found = find(m, path, user)
  if (!isError(found)) {
    const { node } = found
    if (node.kind !== 'file') return 'EISDIR'
    if (!allowed(m, user, node, 'w')) return 'EACCES'
    const sized = size !== undefined || (append && node.size !== undefined)
    const next: FileNode = { ...node, text: append ? node.text + text : text, size: sized ? (append ? sizeOf(node) : 0) + (size ?? bytes(text)) : undefined, mtime: m.now }
    if (blocksOf(next) - blocksOf(node) > freeSpace(m)) return 'ENOSPC'
    return put(m, found.path, next)
  }
  if (found !== 'ENOENT') return found
  const target = spot(m, path, user)
  if (isError(target)) return target
  const node: FileNode = { kind: 'file', text, mode: 0o644, owner: user, group: groupOf(m, user), mtime: m.now, ...(size !== undefined && { size }) }
  if (blocksOf(node) > freeSpace(m)) return 'ENOSPC'
  return touchDir(put(m, target, node), parentOf(target))
}

export function makeDir(m: Machine, path: string, user: string, mode = 0o755): Machine | FsError {
  if (exists(m, path)) return 'EEXIST'
  const target = spot(m, path, user)
  if (isError(target)) return target
  const node: DirNode = { kind: 'dir', mode, owner: user, group: groupOf(m, user), mtime: m.now }
  return touchDir(put(m, target, node), parentOf(target))
}

/** Удалить запись вместе со всем, что внутри. Пустая ли папка и можно ли её удалять, решает команда. */
export function remove(m: Machine, path: string, user: string): Machine | FsError {
  const found = find(m, path, user, false)
  if (isError(found)) return found
  const dir = m.disk[parentOf(found.path)]!
  if (!allowed(m, user, dir, 'w') || !allowed(m, user, dir, 'x')) return 'EACCES'
  // Липкий бит на /tmp: чужое удалить нельзя.
  if (dir.mode & 0o1000 && user !== 'root' && found.node.owner !== user) return 'EPERM'
  const gone = new Set(treeOf(m.disk, found.path))
  const disk = Object.fromEntries(Object.entries(m.disk).filter(([at]) => !gone.has(at)))
  // Файл, который держит открытым программа, с диска не уходит, пока она его не закроет.
  const procs = m.procs.map((proc) => (proc.open?.some((file) => gone.has(file.path)) ? { ...proc, open: proc.open.map((file) => (gone.has(file.path) ? { ...file, deleted: true } : file)) } : proc))
  return touchDir({ ...m, disk, procs }, parentOf(found.path))
}

/** Копия дерева на новое место. keep - сохранить владельца, права и время (cp -a, mv). */
export function copyTree(m: Machine, from: string, to: string, user: string, keep = false): Machine | FsError {
  const target = spot(m, to, user)
  if (isError(target)) return target
  const disk = { ...m.disk }
  let need = 0
  for (const path of treeOf(m.disk, from)) {
    const node = m.disk[path]!
    if (!allowed(m, user, node, 'r')) return 'EACCES'
    disk[target + path.slice(from.length)] = keep ? node : { ...node, owner: user, group: groupOf(m, user), mtime: m.now }
    need += blocksOf(node)
  }
  if (need > freeSpace(m)) return 'ENOSPC'
  return touchDir({ ...m, disk }, parentOf(target))
}

/** Перенос на том же диске: меняются только имена, поэтому получается и на полном диске. */
export function moveTree(m: Machine, from: string, to: string, user: string): Machine | FsError {
  const gone = remove(m, from, user)
  if (isError(gone)) return gone
  const target = spot(gone, to, user)
  if (isError(target)) return target
  const disk = { ...gone.disk }
  for (const path of treeOf(m.disk, from)) disk[target + path.slice(from.length)] = m.disk[path]!
  // Программа держит сам файл, а не имя: журнал под новым именем по-прежнему её.
  const procs = m.procs.map((proc) => (proc.open?.some((file) => file.path === from) ? { ...proc, open: proc.open.map((file) => (file.path === from ? { ...file, path: target } : file)) } : proc))
  return touchDir({ ...gone, disk, procs }, parentOf(target))
}

/** Поменять права, владельца или время у одной записи. */
export function patchNode(m: Machine, path: string, patch: Partial<Pick<FsNode, 'mode' | 'owner' | 'group' | 'mtime'>>): Machine {
  const node = m.disk[path]
  return node ? put(m, path, { ...node, ...patch } as FsNode) : m
}

export function makeLink(m: Machine, to: string, path: string, user: string): Machine | FsError {
  if (!isError(find(m, path, user, false))) return 'EEXIST'
  const target = spot(m, path, user)
  if (isError(target)) return target
  return touchDir(put(m, target, { kind: 'link', to, mode: 0o777, owner: user, group: groupOf(m, user), mtime: m.now }), parentOf(target))
}

/** Права буквами: drwxr-xr-x. */
export function modeText(node: FsNode): string {
  const letters = [6, 3, 0].map((shift) => {
    const bits = (node.mode >> shift) & 7
    return `${bits & 4 ? 'r' : '-'}${bits & 2 ? 'w' : '-'}${bits & 1 ? 'x' : '-'}`
  })
  const sticky = node.mode & 0o1000
  return `${node.kind === 'dir' ? 'd' : node.kind === 'link' ? 'l' : '-'}${letters[0]}${letters[1]}${sticky ? `${letters[2]!.slice(0, 2)}t` : letters[2]}`
}
