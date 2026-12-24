import type { Manual } from '@/shared/bench/types'
import type { Ctx, Result } from './types'

export interface Opts {
  has: (...names: string[]) => boolean
  /** Значение ключа; если его дали несколько раз - последнее. */
  get: (...names: string[]) => string | undefined
  all: (...names: string[]) => string[]
  /** Всё, что не ключи. */
  rest: string[]
}

/** Честно говорим, что это предел тренажёра, а не ошибка ученика. */
export const unknownFlag = (name: string, flag: string): Result => ({ err: `тренажёр: ${name} здесь не знает ключ ${flag}. На настоящем сервере посмотри ${name} --help\n`, code: 2 })
export const notHere = (what: string): Result => ({ err: `тренажёр: ${what}\n`, code: 1 })

/**
 * Разобрать ключи по справке команды: что в ней не описано, того команда не умеет.
 * Понимает -la, -n 5, -n5, --name=web, --name web и «--», после которого ключей уже нет.
 */
export function parseArgs({ name, args }: Pick<Ctx, 'name' | 'args'>, manual: Pick<Manual, 'flags' | 'takes'>): Opts | Result {
  const known = manual.flags ?? {}
  const takes = new Set(manual.takes)
  const found: [string, string][] = []
  const rest: string[] = []
  for (let at = 0; at < args.length; at++) {
    const word = args[at]!
    if (word === '--') {
      rest.push(...args.slice(at + 1))
      break
    }
    if (!word.startsWith('-') || word === '-') {
      rest.push(word)
      continue
    }
    const cut = word.indexOf('=')
    const flag = word.startsWith('--') && cut > 0 ? word.slice(0, cut) : word
    if (flag in known) {
      if (cut > 0 && flag !== word) found.push([flag, word.slice(cut + 1)])
      else if (takes.has(flag)) found.push([flag, args[++at] ?? ''])
      else found.push([flag, ''])
      continue
    }
    if (word.startsWith('--')) return unknownFlag(name, flag)
    // Слитные короткие: -la или -n5.
    for (let i = 1; i < word.length; i++) {
      const letter = `-${word[i]}`
      if (!(letter in known)) return unknownFlag(name, letter)
      if (takes.has(letter)) {
        found.push([letter, word.slice(i + 1) || (args[++at] ?? '')])
        break
      }
      found.push([letter, ''])
    }
  }
  const all = (...names: string[]) => found.filter(([flag]) => names.includes(flag)).map(([, value]) => value)
  return { has: (...names) => found.some(([flag]) => names.includes(flag)), get: (...names) => all(...names).at(-1), all, rest }
}

export const isResult = (value: Opts | Result): value is Result => !('rest' in value)
