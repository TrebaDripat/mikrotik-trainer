import { sha1 } from './sha1'
import type { Commit, Files } from './types'

/** Объекты git: файл, папка и коммит. Имя каждого - отпечаток содержимого, поэтому учебные id те же, что дал бы настоящий git. */
export type ObjectKind = 'blob' | 'tree' | 'commit'

const encoder = new TextEncoder()

function concat(parts: Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

export function objectId(kind: ObjectKind, body: Uint8Array | string): string {
  const bytes = typeof body === 'string' ? encoder.encode(body) : body
  return sha1(concat([encoder.encode(`${kind} ${bytes.length}\0`), bytes]))
}

export const blobId = (text: string) => objectId('blob', text)
export const short = (id: string) => id.slice(0, 7)

export interface TreeEntry {
  name: string
  kind: 'blob' | 'tree'
  id: string
}

/** Что лежит в папке снимка: её файлы и вложенные папки. dir с чертой на конце, корень - пустая строка. */
export function treeEntries(files: Files, dir = ''): TreeEntry[] {
  const names = new Map<string, boolean>()
  for (const path of Object.keys(files)) {
    if (!path.startsWith(dir)) continue
    const [name = '', ...deeper] = path.slice(dir.length).split('/')
    names.set(name, deeper.length > 0)
  }
  // Порядок важен для отпечатка: папка стоит так, будто на конце имени есть черта.
  const key = ([name, folder]: [string, boolean]) => (folder ? `${name}/` : name)
  return [...names]
    .sort((a, b) => (key(a) < key(b) ? -1 : 1))
    .map(([name, folder]) => ({ name, kind: folder ? 'tree' : 'blob', id: folder ? treeId(files, `${dir}${name}/`) : blobId(files[dir + name]!) }))
}

const treeBody = (files: Files, dir: string) =>
  concat(treeEntries(files, dir).flatMap(({ name, kind, id }) => [encoder.encode(`${kind === 'tree' ? '40000' : '100644'} ${name}\0`), Uint8Array.from(id.match(/../g)!, (pair) => parseInt(pair, 16))]))

export const treeId = (files: Files, dir = ''): string => objectId('tree', treeBody(files, dir))

const when = (at: number) => `${Math.floor(at / 1000)} +0000`

/** Коммит в том виде, в каком его хранит git. */
export const commitText = ({ files, parents, author, at, committer = author, committedAt = at, message }: Omit<Commit, 'id'>) =>
  `tree ${treeId(files)}\n${parents.map((id) => `parent ${id}\n`).join('')}author ${author} ${when(at)}\ncommitter ${committer} ${when(committedAt)}\n\n${message}\n`

export const seal = (commit: Omit<Commit, 'id'>): Commit => ({ id: objectId('commit', commitText(commit)), ...commit })

/** Все файлы и папки снимка: имя объекта - размер в байтах. По ним считают, сколько ехать на сервер. */
export function objectsIn(files: Files, dir = ''): Map<string, number> {
  const found = new Map<string, number>([[treeId(files, dir), treeBody(files, dir).length]])
  for (const { name, kind, id } of treeEntries(files, dir)) {
    if (kind === 'blob') found.set(id, encoder.encode(files[dir + name]).length)
    else for (const [inner, size] of objectsIn(files, `${dir}${name}/`)) found.set(inner, size)
  }
  return found
}
