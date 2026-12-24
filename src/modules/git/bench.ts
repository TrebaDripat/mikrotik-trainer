import { completeLine, MANUALS, promptOf, runLine, saveText, type Machine } from '@/core/shell'
import { createBench, type WorkDef } from '@/shared/bench'
import { freeShop } from './story'

/** Задания и поломки Git: каждое в своём файле works/<id>.ts, находятся сами. */
const FILES = import.meta.glob<{ work: WorkDef<Machine> }>(['./works/*.ts', '!./works/*.test.ts'], { eager: true })

/** Ветка прямо в приглашении, как в Git Bash и в большинстве настроенных терминалов: dev@laptop:~/shop (main)$ */
export function gitPrompt(m: Machine): string {
  const folder = Object.keys(m.repos).find((path) => m.cwd === path || m.cwd.startsWith(`${path}/`))
  const repo = folder === undefined ? undefined : m.repos[folder]
  if (!repo) return promptOf(m)
  const { head, pending, bisect } = repo
  const place = pending?.kind === 'rebase' ? pending.branch : 'branch' in head ? head.branch : `(${head.commit.slice(0, 7)}...)`
  const state = pending ? { merge: '|MERGING', rebase: '|REBASE', 'cherry-pick': '|CHERRY-PICKING', revert: '|REVERTING' }[pending.kind] : bisect ? '|BISECTING' : ''
  return promptOf(m).replace(/[$#]$/, (sign) => ` (${place}${state})${sign}`)
}

export const useGit = createBench<Machine>({
  place: 'git',
  free: freeShop,
  run: runLine,
  prompt: gitPrompt,
  complete: completeLine,
  save: saveText,
  manuals: { ...MANUALS, sudo: { about: 'выполнить от имени главного, root' } },
  defs: Object.values(FILES).map((file) => file.work),
})
