import type { Word } from '@/shared/bench/tokens'
import { absolute, childrenOf, homeOf, isError, find } from './fs'
import type { Machine } from './types'

/** Что оболочка подставляет в слова до запуска команды. */
export interface Scope {
  m: Machine
  user: string
  /** $0, $1, $2 внутри скрипта. */
  params: string[]
  /** set -u: неизвестная переменная - ошибка. */
  strict: boolean
  /** $(команда): выполнить и отдать ответ. */
  capture: (line: string) => string
}

export class UnboundError extends Error {}

/** Номер процесса самой оболочки: его печатает $$, а у фоновых задач он в колонке PPID. */
export const SHELL_PID = 2214

function variable(name: string, scope: Scope): string {
  const { m, params } = scope
  if (name === '?') return String(m.last)
  if (name === '#') return String(Math.max(0, params.length - 1))
  if (name === '@' || name === '*') return params.slice(1).join(' ')
  if (name === '$') return String(SHELL_PID)
  if (/^\d$/.test(name)) return params[Number(name)] ?? ''
  const builtin: Record<string, string> = { HOME: homeOf(m, m.user), USER: m.user, PWD: m.cwd, HOSTNAME: m.host, SHELL: '/bin/bash', PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin', LANG: 'C.UTF-8' }
  const value = m.vars[name] ?? builtin[name]
  if (value === undefined && scope.strict) throw new UnboundError(`${name}: unbound variable`)
  return value ?? ''
}

export function substitute(text: string, scope: Scope): string {
  let out = ''
  for (let at = 0; at < text.length; at++) {
    if (text[at] !== '$') {
      out += text[at]
      continue
    }
    if (text[at + 1] === '(') {
      let depth = 0
      let end = at + 1
      do {
        if (text[end] === '(') depth++
        if (text[end] === ')') depth--
        end++
      } while (end < text.length && depth > 0)
      out += scope.capture(text.slice(at + 2, end - 1)).replace(/\n+$/, '')
      at = end - 1
      continue
    }
    const braced = /^\$\{(\w+)(?::-([^}]*))?\}/.exec(text.slice(at))
    if (braced) {
      const [whole, name = '', fallback] = braced
      out += fallback === undefined ? variable(name, scope) : (scope.m.vars[name] ?? fallback)
      at += whole.length - 1
      continue
    }
    const plain = /^\$(\w+|[?#@*$])/.exec(text.slice(at))
    if (!plain) {
      out += '$'
      continue
    }
    const [whole, name = ''] = plain
    // $12 - это $1 и цифра 2, как в настоящей оболочке.
    const short = /^\d/.test(name) ? name[0]! : name
    out += variable(short, scope)
    at += /^\d/.test(name) ? 1 : whole.length - 1
  }
  return out
}

const toPattern = (glob: string) => new RegExp(`^${glob.replace(/[.+^${}()|\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')}$`)

/** Развернуть звёздочки: access* , *.log, /var/log/nginx/*. Ничего не подошло - слово остаётся как есть. */
export function globPaths(m: Machine, glob: string, user: string): string[] {
  const full = glob.startsWith('/')
  let found: string[] = [full ? '/' : '']
  for (const part of glob.split('/').filter(Boolean)) {
    found = found.flatMap((base) => {
      const shown = (name: string) => (base === '' ? name : base === '/' ? `/${name}` : `${base}/${name}`)
      if (!/[*?]/.test(part)) return isError(find(m, shown(part), user)) ? [] : [shown(part)]
      const dir = find(m, base || '.', user)
      if (isError(dir) || dir.node.kind !== 'dir') return []
      const pattern = toPattern(part)
      return childrenOf(m.disk, dir.path)
        .filter((name) => pattern.test(name) && (part.startsWith('.') || !name.startsWith('.')))
        .map(shown)
    })
  }
  return found.filter((path) => path !== '' && path !== '/')
}

/** Одно слово строки превращается в ноль, одно или несколько слов для команды. */
export function expandWord(word: Word, scope: Scope): string[] {
  const fields: { text: string; glob: boolean }[] = [{ text: '', glob: false }]
  let quoted = false
  word.pieces.forEach(({ text, quote }, index) => {
    const last = fields.at(-1)!
    if (quote) {
      quoted = true
      last.text += quote === '"' ? substitute(text, scope) : text
      return
    }
    let source = text
    if (index === 0 && /^~(\/|$)/.test(source)) source = homeOf(scope.m, scope.m.user) + source.slice(1)
    const ready = substitute(source, scope)
    const chunks = source.includes('$') ? ready.split(/\s+/) : [ready]
    chunks.forEach((chunk, at) => {
      if (at > 0) fields.push({ text: '', glob: false })
      const field = fields.at(-1)!
      field.text += chunk
      if (/[*?]/.test(chunk)) field.glob = true
    })
  })
  return fields.flatMap((field) => {
    if (field.glob) {
      const paths = globPaths(scope.m, field.text, scope.user)
      if (paths.length > 0) return paths
    }
    return field.text === '' && !quoted ? [] : [field.text]
  })
}

/** Продолжения пути для Tab: слова целиком, папки с чертой на конце. */
export function completePath(m: Machine, word: string, user: string): string[] {
  const cut = word.lastIndexOf('/') + 1
  const base = word.slice(0, cut)
  const start = word.slice(cut)
  const dir = find(m, base.startsWith('~/') ? homeOf(m, user) + base.slice(1) : base || '.', user)
  if (isError(dir) || dir.node.kind !== 'dir') return []
  return childrenOf(m.disk, dir.path)
    .filter((name) => name.startsWith(start) && (start.startsWith('.') || !name.startsWith('.')))
    .map((name) => {
      const found = find(m, absolute(m, name, dir.path), 'root')
      return `${base}${name}${!isError(found) && found.node.kind === 'dir' ? '/' : ''}`
    })
}
