import { completePath } from './expand'
import { homeOf } from './fs'
import { COMMANDS } from './run'
import type { Machine } from './types'

/** Продолжения последнего слова для клавиши Tab. */
export function completeLine(m: Machine, line: string): string[] {
  const segment = line.split(/\||&&|;/).at(-1)!.trimStart()
  const words = segment.split(/\s+/)
  const last = words.at(-1) ?? ''
  const before = words.slice(0, -1).filter((word) => word !== 'sudo')
  if (before.length === 0) {
    const names = Object.entries(COMMANDS).filter(([, command]) => !command.pkg || m.packages[command.pkg]).map(([name]) => name)
    return last.includes('/') ? completePath(m, last, m.user) : [...names, 'sudo'].filter((name) => name.startsWith(last)).sort()
  }
  const command = COMMANDS[before[0]!]
  const known = [...(before.length === 1 ? Object.keys(command?.manual.sub ?? {}) : []), ...(command?.complete?.(m, before.slice(1)) ?? [])]
  const fitting = [...new Set(known)].filter((word) => word.startsWith(last)).sort()
  return fitting.length > 0 && last !== '' ? fitting : known.length > 0 && last === '' ? fitting : completePath(m, last, m.user)
}

/** deploy@shop-1:~$ */
export function promptOf(m: Machine): string {
  const home = homeOf(m)
  const where = m.cwd === home ? '~' : m.cwd.startsWith(`${home}/`) ? `~${m.cwd.slice(home.length)}` : m.cwd
  return `${m.user}@${m.host}:${where}${m.user === 'root' ? '#' : '$'}`
}
