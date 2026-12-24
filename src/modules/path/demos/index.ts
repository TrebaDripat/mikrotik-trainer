import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import { DEV_DEMO_IDS, type DevDemoId } from '@/modules/devops/demos/ids'

/** Живые картинки уроков. Каждая лежит в своей папке demos/<id>/index.tsx и открывается отдельным куском. */
export const DEMO_IDS = [
  // Что такое сеть
  'office-map', 'layers', 'speed',
  // Провода и свитч
  'cable', 'switch-learning', 'loop',
  // Адреса и маршруты
  'mask-bits', 'own-or-foreign', 'route-table', 'two-offices',
  // Службы и интернет
  'tcp-udp', 'open-site', 'failover',
  // Защита и Wi-Fi
  'firewall-sandbox', 'conn-state', 'wifi-channels', 'wifi-walls',
  // VLAN и VPN
  'access-matrix', 'tunnel', 'mtu',
  // Уход и поиск поломок
  'queue', 'bisect', 'cases',
] as const

export type DemoId = (typeof DEMO_IDS)[number]

const FILES = import.meta.glob<{ default: ComponentType }>(['./*/index.tsx', '../../devops/demos/*/index.tsx'])

/** Картинки обоих направлений. null - картинку ещё не нарисовали. */
export const DEMOS = Object.fromEntries(
  [...DEMO_IDS, ...DEV_DEMO_IDS].map((id) => {
    const load = FILES[`./${id}/index.tsx`] ?? FILES[`../../devops/demos/${id}/index.tsx`]
    return [id, load ? lazy(load) : null]
  }),
) as Record<DemoId | DevDemoId, LazyExoticComponent<ComponentType> | null>
