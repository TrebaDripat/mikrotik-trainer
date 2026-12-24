import type { WorkId } from '@/shared/devops/works'
import type { Incident } from './types'

/** Каждое происшествие лежит в своём файле: incidents/<id>.ts. */
const FILES = import.meta.glob<{ incident?: Incident }>(['./incidents/*.ts', '!./incidents/*.test*.ts'], { eager: true })

/** Написанные происшествия. */
export const INCIDENTS: Partial<Record<WorkId, Incident>> = Object.fromEntries(Object.values(FILES).flatMap(({ incident }) => (incident ? [[incident.id, incident]] : [])))
