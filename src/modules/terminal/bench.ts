import { completeLine, MANUALS, promptOf, runLine, saveText, shopServer, type Machine } from '@/core/shell'
import { createBench, type WorkDef } from '@/shared/bench'

/** Задания и поломки сервера: каждое в своём файле works/<id>.ts, находятся сами. Образцы - look-around.ts и bad-gateway.ts. */
const FILES = import.meta.glob<{ work: WorkDef<Machine> }>(['./works/*.ts', '!./works/*.test.ts'], { eager: true })

export const useTerminal = createBench<Machine>({
  place: 'terminal',
  free: shopServer,
  run: runLine,
  prompt: promptOf,
  complete: completeLine,
  save: saveText,
  manuals: { ...MANUALS, sudo: { about: 'выполнить от имени главного, root', flags: { '-u': 'от имени другого пользователя', '-i': 'стать root надолго' }, takes: ['-u'] } },
  defs: Object.values(FILES).map((file) => file.work),
})
