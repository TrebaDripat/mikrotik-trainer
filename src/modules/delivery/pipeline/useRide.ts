import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import type { ChangeId } from './changes'
import { rideLength, type Line, type Ride } from './logic'

/** Сколько правка стоит под одним этапом. */
const STEP_MS = 430

/** Поездка правок по ленте. Без анимации итог наступает сразу. */
export function useRide(line: Line, onEnd: (ids: ChangeId[]) => void) {
  const [ride, setRide] = useState<Ride | null>(null)
  const calm = useReducedMotion()
  const finish = useRef(onEnd)
  useEffect(() => {
    finish.current = onEnd
  })
  useEffect(() => {
    if (!ride) return
    const timer = setTimeout(() => {
      if (ride.tick < rideLength(line, ride.ids)) return setRide({ ...ride, tick: ride.tick + 1 })
      setRide(null)
      finish.current(ride.ids)
    }, STEP_MS)
    return () => clearTimeout(timer)
  }, [ride, line])
  return { ride, start: (ids: ChangeId[]) => (calm ? onEnd(ids) : setRide({ ids, tick: 0 })), stop: () => setRide(null) }
}
