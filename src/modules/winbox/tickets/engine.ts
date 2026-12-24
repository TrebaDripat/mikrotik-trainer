import { stateAfter } from '@/core/router/presets'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { runProbe } from '@/core/sim/evaluate'
import type { ProbeResult } from '@/core/sim/types'
import type { TicketId } from '@/shared/tickets'
import { useApp } from '@/store'
import { switchVersion } from '../engine/actions'
import { TICKET_DEFS } from './data'
import type { Lines, TicketDef } from './types'

export const ticketDef = (id: TicketId): TicketDef | undefined => TICKET_DEFS.find((ticket) => ticket.id === id)

export const linesFor = (lines: Lines, version: RosVersion): string[] => (typeof lines === 'function' ? lines(version) : lines)

export const canBeIn = (ticket: TicketDef, version: RosVersion): boolean => !ticket.versions || ticket.versions.includes(version)

/** Взять заявку: роутер становится таким, каким был до беды, и его тут же ломают. Отменить поломку кнопкой Undo нельзя. */
export function startTicket(id: TicketId, wanted: RosVersion = useApp.getState().version) {
  const ticket = ticketDef(id)
  if (!ticket) return
  const version = canBeIn(ticket, wanted) ? wanted : ticket.versions![0]!
  const app = useApp.getState()
  app.setWindows(() => [])
  app.setMessage(null)
  app.setCommentFor(null)
  app.setSafeModeBackup(null)
  if (app.version !== version) switchVersion(version)
  app.setOpenMenu(null)
  app.setOpenAddMenu(null)
  const before = stateAfter(ticket.base, version)
  app.loadConfig(ticket.breakIt(before, version))
  app.beginTicket({ id, version, before, hints: 0 })
}

export interface TicketState {
  /** Проверки, которые ещё не проходят. */
  failed: ProbeResult[]
  /** Работает, но починено небрежно: что не так. */
  careless: string | null
  /** Заявку можно закрывать. */
  ready: boolean
}

/** Что с заявкой прямо сейчас. Решают только настройки роутера. */
export function ticketState(ticket: TicketDef, config: RouterConfig, version: RosVersion): TicketState {
  const failed = [...ticket.solved, ...ticket.keep].map((id) => runProbe(id, config, version)).filter((result) => !result.ok)
  const careless = failed.length === 0 ? (ticket.careless?.(config, version) ?? null) : null
  return { failed, careless, ready: failed.length === 0 && careless === null }
}
