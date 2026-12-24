import type { Ctx, Draft, Row, ToolDef } from './types'

/** Что уже показал инструмент. */
export interface ToolRun {
  rows: Row[]
  /** Который круг идёт, с нуля. */
  turn: number
  /** Какая строка круга следующая. */
  at: number
  done: boolean
}

export const NEW_RUN: ToolRun = { rows: [], turn: 0, at: 0, done: false }

/** Больше строк на экране не нужно: дальше инструмент останавливается сам. */
const LIMIT = 300

/** Следующий шаг: ещё одна строка или, у Torch и Traceroute после первого круга, свежие числа во всех строках. */
export function advance(tool: ToolDef, run: ToolRun, draft: Draft, ctx: Ctx): ToolRun {
  if (run.done) return run
  const round = tool.rows(draft, ctx, run.turn)
  if (tool.after === 'refresh' && run.turn > 0) return { ...run, rows: round, turn: run.turn + 1 }
  const row = round[run.at]
  const rows = row ? [...run.rows, row] : run.rows
  if (run.at + 1 < round.length) return { ...run, rows, at: run.at + 1 }
  const next = { rows, turn: run.turn + 1, at: 0, done: false }
  if (tool.after === 'refresh') return next
  return { ...next, done: tool.after === 'stop' || rows.length >= LIMIT || tool.rows(draft, ctx, next.turn).length === 0 }
}
