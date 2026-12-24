import { lazy } from 'react'

export type ModuleId = 'packets' | 'subnets' | 'winbox' | 'cheatsheet'

/** Четыре раздела приложения. Каждый грузится отдельным куском, когда его открыли. */
export const MODULES = [
  { id: 'packets', title: 'Визуальная теория пакетов', view: lazy(() => import('@/modules/packets')) },
  { id: 'subnets', title: 'Стенд подсетей и VLAN', view: lazy(() => import('@/modules/subnets')) },
  { id: 'winbox', title: 'Тренажёр WinBox (v6 / v7)', view: lazy(() => import('@/modules/winbox')) },
  { id: 'cheatsheet', title: 'Шпаргалка админа', view: lazy(() => import('@/modules/cheatsheet')) },
] as const satisfies readonly { id: ModuleId; title: string; view: unknown }[]
