import { useEffect } from 'react'
import { create } from 'zustand'
import { tickMachine } from '@/core/cluster'
import { useCluster } from './bench'

/** Скорость времени в кластере: 0 - пауза. */
export type Speed = 0 | 1 | 5
const SECOND = 1000

export const useSpeed = create<{ speed: Speed }>()(() => ({ speed: 1 }))
export const setSpeed = (speed: Speed) => useSpeed.setState({ speed })

/** Прошло время. Экран терминала при этом тот же самый: иначе он каждую секунду прыгал бы к последней строке. */
export function passTime(ms: number) {
  const { act, screen } = useCluster.getState()
  act((machine) => tickMachine(machine, ms))
  useCluster.setState({ screen })
}

/** Время идёт само, пока раздел открыт и вкладка видна. */
export function useClock() {
  const speed = useSpeed((s) => s.speed)
  useEffect(() => {
    if (speed === 0) return
    const timer = setInterval(() => {
      if (!document.hidden) passTime(speed * SECOND)
    }, SECOND)
    return () => clearInterval(timer)
  }, [speed])
}
