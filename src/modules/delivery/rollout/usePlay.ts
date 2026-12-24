import { useEffect, useRef, useState } from 'react'

/** Ход времени: пока играет, раз в tick миллисекунд просит следующую секунду. Дошли до конца - ждёт, не появится ли продолжение. */
export function usePlay({ second, last, tick, onSecond }: { second: number; last: number; tick: number; onSecond: (second: number) => void }) {
  const [on, setOn] = useState(false)
  const playing = on && second < last
  const report = useRef(onSecond)
  useEffect(() => {
    report.current = onSecond
  })
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => report.current(second + 1), tick)
    return () => clearTimeout(timer)
  }, [playing, second, tick])
  return { playing, setOn }
}
