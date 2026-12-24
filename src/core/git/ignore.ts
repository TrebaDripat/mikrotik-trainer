import type { Files } from './types'

interface Rule {
  test: RegExp
  /** «!образец» возвращает файл обратно. */
  keep: boolean
  dirOnly: boolean
}

const escape = (text: string) => text.replace(/[.+^${}()|\\]/g, '\\$&')

/** Образец git в регулярное выражение: «*» не переходит через черту, «**» переходит. */
export function globSource(glob: string): string {
  return glob
    .split(/(\/\*\*\/|^\*\*\/|\/\*\*$|\*\*|\*|\?|\[[^\]]*\])/)
    .map((part) => {
      if (part === '/**/') return '/(?:.*/)?'
      if (part === '**/') return '(?:.*/)?'
      if (part === '/**') return '/.*'
      if (part === '**') return '.*'
      if (part === '*') return '[^/]*'
      if (part === '?') return '[^/]'
      return part.startsWith('[') ? part.replace(/^\[!/, '[^') : escape(part)
    })
    .join('')
}

function ruleOf(line: string, base: string): Rule | null {
  let glob = line.replace(/\r$/, '').replace(/(?<!\\) +$/, '')
  if (!glob || glob.startsWith('#')) return null
  const keep = glob.startsWith('!')
  if (keep) glob = glob.slice(1)
  glob = glob.replace(/^\\([#!])/, '$1')
  const dirOnly = glob.endsWith('/')
  if (dirOnly) glob = glob.slice(0, -1)
  // Черта внутри или в начале привязывает образец к папке, где лежит .gitignore; иначе он ловит имя на любой глубине.
  const anywhere = glob.includes('/') ? '' : '(?:.*/)?'
  return { test: new RegExp(`^${escape(base)}${anywhere}${globSource(glob.replace(/^\//, ''))}$`), keep, dirOnly }
}

/** Правила всех .gitignore проекта. Спрашивают только о файлах, которых ещё нет в индексе: на остальные они не действуют. */
export function ignorer(files: Files): (path: string) => boolean {
  const rules = Object.keys(files)
    .filter((path) => path === '.gitignore' || path.endsWith('/.gitignore'))
    .sort((a, b) => a.split('/').length - b.split('/').length)
    .flatMap((path) => files[path]!.split('\n').map((line) => ruleOf(line, path.slice(0, -'.gitignore'.length))))
    .filter((rule) => rule !== null)
  // Решает последнее подошедшее правило.
  const hit = (path: string, dir: boolean) => {
    const rule = rules.findLast(({ test, dirOnly }) => (dir || !dirOnly) && test.test(path))
    return rule !== undefined && !rule.keep
  }
  return (path) => {
    const parts = path.split('/')
    // Файл из спрятанной папки обратно не вернуть, поэтому сначала смотрим на папки.
    return parts.some((_, index) => hit(parts.slice(0, index + 1).join('/'), index < parts.length - 1))
  }
}
