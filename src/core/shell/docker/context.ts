import { blocksOf, treeOf } from '../fs'
import type { Machine } from '../types'

/** Папка сборки: что из неё увидит Docker и как строка COPY раскладывает файлы внутри образа. */

/** Путь от корня папки - файл. Папка - путь с чертой на конце. */
export type Source = Record<string, { text: string; mode: number; size: number }>

const plainPath = (path: string) => path.replace(/^\.?\/+/, '').replace(/\/+$/, '')

/** Что уедет в сборку: файлы папки, кроме перечисленных в .dockerignore. */
export function contextFiles(m: Machine, root: string): Source {
  const node = m.disk[`${root}/.dockerignore`]
  const rules = (node?.kind === 'file' ? node.text : '').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'))
  const matches = (path: string, rule: string) => new RegExp(`^${plainPath(rule).replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('**/', '(?:.*/)?').replaceAll('**', '.*').replace(/(?<!\.)\*/g, '[^/]*')}(/|$)`).test(path)
  const hidden = (path: string) => rules.reduce((gone, rule) => (rule.startsWith('!') ? gone && !matches(path, rule.slice(1)) : gone || matches(path, rule)), false)
  return Object.fromEntries(
    treeOf(m.disk, root).flatMap((path) => {
      const inner = path.slice(root === '/' ? 1 : root.length + 1)
      const item = m.disk[path]!
      if (!inner || hidden(inner) || item.kind === 'link') return []
      return [[item.kind === 'dir' ? `${inner}/` : inner, { text: item.kind === 'file' ? item.text : '', mode: item.mode, size: item.kind === 'file' ? blocksOf(item) : 0 }]]
    }),
  )
}

/** COPY откуда куда. Возвращает новые файлы образа или имя того, чего в папке сборки нет. */
export function copyFiles(source: Source, words: string[], workdir: string): { files: Record<string, string>; size: number; mark: string } | { missing: string } {
  const to = words.at(-1)!
  const target = to.startsWith('/') ? to : `${workdir === '/' ? '' : workdir}/${to.replace(/^(\.\/)+/, '').replace(/^\.$/, '')}`
  const files: Record<string, string> = {}
  let size = 0
  let mark = ''
  const many = words.length > 2 || to.endsWith('/') || /^\.?$/.test(to) || to === './'
  for (const word of words.slice(0, -1)) {
    const wanted = plainPath(word === '.' ? '' : word)
    const rule = new RegExp(`^${wanted.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*').replaceAll('?', '[^/]')}$`)
    const names = wanted === '' ? [''] : /[*?]/.test(wanted) ? Object.keys(source).filter((path) => rule.test(plainPath(path))).map(plainPath) : [wanted]
    const found = names.flatMap((name) => Object.keys(source).filter((path) => name === '' || path === name || path === `${name}/` || path.startsWith(`${name}/`)).map((path) => ({ path, name })))
    if (found.length === 0) return { missing: `/${wanted}` }
    for (const { path, name } of found) {
      const item = source[path]!
      const single = path === name
      // Папку COPY раскладывает содержимым, а не саму папку: внутри образа её имени не будет.
      const rest = single ? path.split('/').at(-1)! : path.slice(name === '' ? 0 : name.length + 1)
      const at = single && !many ? target : `${target.replace(/\/$/, '')}/${rest}`
      if (rest !== '') files[at] = item.text
      size += item.size
      mark += `${path}:${item.mode}:${item.text};`
    }
  }
  return { files, size: size + 4096, mark }
}
