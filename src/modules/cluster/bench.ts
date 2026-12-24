import { kubeLaptop, saveKube, shopCluster } from '@/core/cluster'
import { MANUALS, promptOf, type Machine } from '@/core/shell'
import { createBench, type WorkDef } from '@/shared/bench'
import { complete, HAND_MANUALS, run } from './hands'

/** Задания и поломки кластера: каждое в своём файле works/<id>.ts, находятся сами. */
const FILES = import.meta.glob<{ work: WorkDef<Machine> }>(['./works/*.ts', '!./works/*.test.ts'], { eager: true })

export const useCluster = createBench<Machine>({
  place: 'cluster',
  // Без задания открыт работающий магазин: его можно ломать как угодно.
  free: () => kubeLaptop({ cluster: shopCluster() }),
  run,
  prompt: promptOf,
  complete,
  // Сохранить файл может и kubectl edit: тогда правка уходит сразу в кластер.
  save: saveKube,
  manuals: { ...MANUALS, ...HAND_MANUALS, sudo: { about: 'выполнить от имени главного, root', flags: { '-u': 'от имени другого пользователя' }, takes: ['-u'] } },
  defs: Object.values(FILES).map((file) => file.work),
})
