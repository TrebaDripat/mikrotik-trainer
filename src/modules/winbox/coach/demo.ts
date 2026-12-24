import { useApp } from '@/store'
import { runMove } from '../engine/driver'
import { questNow } from './quest-now'
import { useCoach, type Demo } from './state'

/** Сколько курсор едет к цели, мс. */
export const TRAVEL = 750
const PRESS = 320
const FADE = 450

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * «Показать»: курсор доезжает до цели и делает ровно одно движение, дальше ученик снова сам.
 * Рисует курсор Spotlight, а здесь только порядок и время: движение выполнится, даже если рисовать негде.
 */
export async function showMove(from: Demo['from'], still: boolean) {
  const before = questNow(useApp.getState())
  if (!before || useCoach.getState().demo) return
  const travel = still ? 200 : TRAVEL
  const phase = (next: Demo['phase']) => useCoach.setState({ demo: { phase: next, from } })
  try {
    phase('travel')
    await wait(travel)
    if (before.move.action.do === 'drag') {
      phase('carry')
      await wait(travel)
    }
    phase('press')
    await wait(PRESS)
    // Пока курсор ехал, ученик мог щёлкнуть сам: тогда это движение уже не нужно.
    const now = questNow(useApp.getState())
    if (now && now.progress.step.id === before.progress.step.id && JSON.stringify(now.move) === JSON.stringify(before.move)) runMove(now.move, now.progress.step)
    phase('done')
    await wait(FADE)
  } finally {
    useCoach.setState({ demo: null })
  }
}
