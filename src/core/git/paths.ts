import { absolute } from '@/core/shell/fs'
import type { Machine } from '@/core/shell/types'
import { globSource } from './ignore'

/** Имена файлов в командах git: от текущей папки, от папки проекта и по образцу. */

/** Путь от папки проекта; пустая строка - сама папка; null - файл снаружи. */
export function inProject(m: Machine, root: string, word: string): string | null {
  const full = absolute(m, word)
  return full === root ? '' : full.startsWith(`${root}/`) ? full.slice(root.length + 1) : null
}

/** Какие из файлов подходят под слово: сам файл, всё в папке или образец в кавычках ('*.py'). */
export function matching(spec: string, paths: Iterable<string>): string[] {
  const list = [...paths]
  if (spec === '') return list
  if (!/[*?[]/.test(spec)) return list.filter((path) => path === spec || path.startsWith(`${spec}/`))
  const test = new RegExp(`^${globSource(spec).replaceAll('[^/]*', '.*')}(?:/.*)?$`)
  return list.filter((path) => test.test(path))
}

/** Как git status показывает файл из вложенной папки: ../README.md */
export function relative(from: string, path: string): string {
  if (from === '') return path
  const [here, there] = [from.split('/'), path.split('/')]
  let same = 0
  while (same < here.length && same < there.length - 1 && here[same] === there[same]) same++
  return `${'../'.repeat(here.length - same)}${there.slice(same).join('/')}` || './'
}

const encoder = new TextEncoder()
/** Имя не из латинских букв git печатает в кавычках и кодами: "\320\272". Так он делает, пока не попросят иначе. */
export function quoted(path: string): string {
  if (/^[\x20-\x7e]*$/.test(path) && !/["\\]/.test(path)) return path
  const codes = Array.from(encoder.encode(path), (byte) => (byte === 34 || byte === 92 ? `\\${String.fromCharCode(byte)}` : byte >= 32 && byte < 127 ? String.fromCharCode(byte) : `\\${byte.toString(8).padStart(3, '0')}`))
  return `"${codes.join('')}"`
}
