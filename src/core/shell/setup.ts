import { parentOf } from './fs'
import type { Disk, FsNode, Machine } from './types'

/** Помощники, которыми стенды и задания раскладывают файлы на учебном сервере: от имени системы, без вопросов о правах. */

const DAY = 86_400_000

interface Look {
  mode?: number
  owner?: string
  group?: string
  /** Сколько дней назад меняли. */
  days?: number
  size?: number
}
export type Entry = string | { dir: true; look?: Look } | { text: string; look?: Look } | { link: string; look?: Look }

/** Папка с особыми правами. */
export const folder = (look: Look = {}): Entry => ({ dir: true, look })
/** Файл с особыми правами, владельцем, возрастом или размером. */
export const text = (body: string, look: Look = {}): Entry => ({ text: body, look })
export const linkTo = (to: string, look: Look = {}): Entry => ({ link: to, look })

/** Добавить на сервер файлы от имени системы. Недостающие папки появляются сами, владелец у них тот же, что у файла. */
export function withFiles(m: Machine, files: Record<string, Entry>): Machine {
  const disk: Disk = { ...m.disk }
  for (const [path, entry] of Object.entries(files)) {
    const body = typeof entry === 'string' ? { text: entry } : entry
    const { mode, owner = 'root', group = owner === 'root' ? 'root' : (m.users[owner]?.groups[0] ?? owner), days = 0, size }: Look = body.look ?? {}
    const base = { owner, group, mtime: m.now - days * DAY }
    const lost: string[] = []
    for (let dir = parentOf(path); !disk[dir]; dir = parentOf(dir)) lost.push(dir)
    // /home, /var/log и подобные всегда у root: чужой файл внутри хозяина им не меняет.
    for (const dir of lost.reverse()) disk[dir] = { kind: 'dir', mode: 0o755, ...base, ...(/^\/[^/]+$|^\/(var|usr|etc)\/[^/]+$/.test(dir) && { owner: 'root', group: 'root' }) }
    const node: FsNode = 'text' in body ? { kind: 'file', text: body.text, mode: mode ?? 0o644, ...base, ...(size !== undefined && { size }) } : 'link' in body ? { kind: 'link', to: body.link, mode: 0o777, ...base } : { kind: 'dir', mode: mode ?? 0o755, ...base }
    disk[path] = node
  }
  return { ...m, disk }
}

/** Убрать файлы или папки целиком, без вопросов о правах. */
export const withoutFiles = (m: Machine, ...paths: string[]): Machine => ({ ...m, disk: Object.fromEntries(Object.entries(m.disk).filter(([at]) => !paths.some((path) => at === path || at.startsWith(`${path}/`)))) })

/** Правка файла от имени системы: удобно, чтобы сломать стенд. */
export function patchFile(m: Machine, path: string, change: (body: string) => string): Machine {
  const node = m.disk[path]
  if (node?.kind !== 'file') throw new Error(`на стенде нет файла ${path}`)
  return { ...m, disk: { ...m.disk, [path]: { ...node, text: change(node.text), size: undefined } } }
}
