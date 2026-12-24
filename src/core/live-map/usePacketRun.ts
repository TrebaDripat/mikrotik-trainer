import { useCallback, useEffect, useState } from 'react'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { runProbe } from '@/core/sim/evaluate'
import type { MapNodeId, ProbeId, ProbeResult } from '@/core/sim/types'
import { useApp } from '@/store'

/** Кадр показа: пакет летит к узлу (moving) или уже стоит на нём. */
export interface Frame {
  result: ProbeResult
  hop: number
  moving: boolean
  ms: number
}

export interface PacketRun {
  id: number
  /** Узел, который проверяем. */
  node: MapNodeId
  results: ProbeResult[]
  frames: Frame[]
  config: RouterConfig
  version: RosVersion
}

export const FLY_MS = 750
const STAY_MS = 350
/** Последний кадр держим дольше: чтобы успеть увидеть, чем кончилось. */
const FINISH_MS = 700

const framesOf = (result: ProbeResult): Frame[] =>
  result.hops.flatMap((_, hop): Frame[] => {
    const stay: Frame = { result, hop, moving: false, ms: hop === result.hops.length - 1 ? FINISH_MS : STAY_MS }
    return hop === 0 ? [stay] : [{ ...stay, moving: true, ms: FLY_MS }, stay]
  })

/**
 * Показ проверочных пакетов. Итог известен сразу, показ только ведёт взгляд по пути.
 * Настройки поменялись посреди показа - показ снимается: он уже про другой роутер.
 */
export function usePacketRun() {
  const config = useApp((state) => state.config)
  const version = useApp((state) => state.version)
  const [run, setRun] = useState<PacketRun | null>(null)
  const [at, setAt] = useState(0)

  const start = useCallback((node: MapNodeId, probes: ProbeId[]) => {
    const now = useApp.getState()
    const all = probes.map((id) => runProbe(id, now.config, now.version))
    // Есть обрыв - показываем сразу его: удачные проверки перед ним только отнимают время.
    const failed = all.find((result) => !result.ok)
    const results = failed ? [failed] : all
    setAt(0)
    setRun((before) => ({ id: (before?.id ?? 0) + 1, node, results, frames: results.flatMap((result) => framesOf(result)), config: now.config, version: now.version }))
  }, [])

  const live = run && run.config === config && run.version === version ? run : null
  const frame = live?.frames[at] ?? null
  useEffect(() => {
    if (!frame) return
    const timer = setTimeout(() => setAt((before) => before + 1), frame.ms)
    return () => clearTimeout(timer)
  }, [frame])

  return { run: live, frame, start }
}
