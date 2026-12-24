import type { Visit } from '@/core/shell/visit'
import type { Machine } from '@/core/shell/types'
import { catchUp } from './laptop'
import { travel } from './visit'

/** Магазин с улицы, если за его адресом стоит кластер: этим пользуется curl https://shop.example с ноутбука. */

/** Вход держит порты 80 и 443, пока есть хотя бы один Ingress. */
export const streetDoor = (m: Machine, port: number): 'open' | 'refused' => ((port === 80 || port === 443) && (m.kube?.ingresses.length ?? 0) > 0 ? 'open' : 'refused')

export function fromStreet(m: Machine, { path, method }: { path: string; method: string }): Omit<Visit, 'location'> {
  const later = catchUp(m)
  if (!later.kube) return { status: null, failure: 'refused', body: '', type: '', server: '', hops: [], m }
  const { visit, body } = travel(later.kube, path, method)
  // Отвечает ли программа или сам вход, видно по виду ответа.
  const type = /^\s*[[{]/.test(body) ? 'application/json' : /^\s*</.test(body) ? 'text/html' : 'text/plain; charset=utf-8'
  return { status: visit.status, ...(visit.status === null && { failure: visit.stop === 'ingress' ? ('refused' as const) : ('timeout' as const) }), body, type, server: '', hops: [], m: later }
}
