import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { TrackId } from '@/shared/tracks'

export type ModuleId =
  | 'path' | 'packets' | 'subnets' | 'winbox' | 'cheatsheet'
  | 'devops' | 'terminal' | 'git' | 'delivery' | 'cluster' | 'oncall' | 'notes'

export interface ModuleInfo {
  id: ModuleId
  /** Направление, в котором стоит вкладка. */
  track: TrackId
  title: string
  /** Имя вкладки на узком экране. */
  short: string
  view: LazyExoticComponent<ComponentType>
}

/** Разделы приложения. Каждый грузится отдельным куском, когда его открыли. */
export const MODULES: readonly ModuleInfo[] = [
  { id: 'path', track: 'net', title: 'Путь админа', short: 'Путь админа', view: lazy(() => import('@/modules/path')) },
  { id: 'packets', track: 'net', title: 'Визуальная теория пакетов', short: 'Теория пакетов', view: lazy(() => import('@/modules/packets')) },
  { id: 'subnets', track: 'net', title: 'Стенд подсетей и VLAN', short: 'Подсети и VLAN', view: lazy(() => import('@/modules/subnets')) },
  { id: 'winbox', track: 'net', title: 'Тренажёр WinBox (v6 / v7)', short: 'WinBox', view: lazy(() => import('@/modules/winbox')) },
  { id: 'cheatsheet', track: 'net', title: 'Шпаргалка админа', short: 'Шпаргалка', view: lazy(() => import('@/modules/cheatsheet')) },
  { id: 'devops', track: 'devops', title: 'Путь DevOps', short: 'Путь DevOps', view: lazy(() => import('@/modules/devops')) },
  { id: 'terminal', track: 'devops', title: 'Сервер и терминал', short: 'Терминал', view: lazy(() => import('@/modules/terminal')) },
  { id: 'git', track: 'devops', title: 'Ветки Git', short: 'Git', view: lazy(() => import('@/modules/git')) },
  { id: 'delivery', track: 'devops', title: 'Конвейер выпуска', short: 'Конвейер', view: lazy(() => import('@/modules/delivery')) },
  { id: 'cluster', track: 'devops', title: 'Кластер Kubernetes', short: 'Кластер', view: lazy(() => import('@/modules/cluster')) },
  { id: 'oncall', track: 'devops', title: 'Дежурство', short: 'Дежурство', view: lazy(() => import('@/modules/oncall')) },
  { id: 'notes', track: 'devops', title: 'Шпаргалка DevOps', short: 'Шпаргалка', view: lazy(() => import('@/modules/notes')) },
]
