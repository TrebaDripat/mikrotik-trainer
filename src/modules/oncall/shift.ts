import { create } from 'zustand'
import { benchKey, registerBench } from '@/shared/bench/registry'
import { worksIn, type WorkId } from '@/shared/devops/works'
import { readSession, writeSession } from '@/shared/session'
import { useApp } from '@/store'
import { INCIDENTS } from './catalog'
import { begin, type Shift } from './engine'

const KEY = benchKey('oncall')

/** Идущая смена: переживает обновление страницы и исчезает вместе со сбросом прогресса. */
export const useShift = create<{ shift: Shift | null }>()(() => ({ shift: readSession<Shift | null>(KEY, null) }))
useShift.subscribe(({ shift }) => writeSession(KEY, shift ?? undefined))
registerBench(() => useShift.setState({ shift: null }))

export const setShift = (shift: Shift | null) => useShift.setState({ shift })

/** Зазвонил телефон: начать смену с начала. */
export function call(id: WorkId) {
  const incident = INCIDENTS[id]
  if (incident) setShift(begin(incident))
}

/** Смены, к которым написано происшествие, по порядку. */
export const SHIFTS = worksIn('oncall').filter((work) => INCIDENTS[work.id])

/** Следующая смена, которой ещё не было. */
export function useNextShift(id: WorkId) {
  const done = useApp((s) => s.worksDone)
  const at = SHIFTS.findIndex((work) => work.id === id)
  return [...SHIFTS.slice(at + 1), ...SHIFTS.slice(0, at)].find((work) => !done[work.id])
}
