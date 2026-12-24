import { TICKETS } from '@/shared/tickets'
import type { TicketDef } from '../types'

/** Каждая заявка лежит в своём файле data/<id>.ts. Порядок берётся из оглавления. */
const FILES = import.meta.glob<{ ticket: TicketDef }>(['./*.ts', '!./index.ts', '!./*.test.ts'], { eager: true })

export const TICKET_DEFS: TicketDef[] = TICKETS.flatMap(({ id }) => {
  const file = FILES[`./${id}.ts`]
  return file ? [file.ticket] : []
})
