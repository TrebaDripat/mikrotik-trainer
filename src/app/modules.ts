import { lazy } from 'react'

export type ModuleId = 'path' | 'packets' | 'subnets' | 'winbox' | 'cheatsheet'

/** Разделы приложения. Каждый грузится отдельным куском, когда его открыли. short - имя вкладки на узком экране. */
export const MODULES = [
  { id: 'path', title: 'Путь админа', short: 'Путь админа', view: lazy(() => import('@/modules/path')) },
  { id: 'packets', title: 'Визуальная теория пакетов', short: 'Теория пакетов', view: lazy(() => import('@/modules/packets')) },
  { id: 'subnets', title: 'Стенд подсетей и VLAN', short: 'Подсети и VLAN', view: lazy(() => import('@/modules/subnets')) },
  { id: 'winbox', title: 'Тренажёр WinBox (v6 / v7)', short: 'WinBox', view: lazy(() => import('@/modules/winbox')) },
  { id: 'cheatsheet', title: 'Шпаргалка админа', short: 'Шпаргалка', view: lazy(() => import('@/modules/cheatsheet')) },
] as const satisfies readonly { id: ModuleId; title: string; short: string; view: unknown }[]
