import type { RosVersion, RouterConfig } from '@/core/router/types'
import type { ProbeId, ProbeResult } from './types'

/** Пройдёт ли проверочный пакет через роутер с такими настройками. Чистая функция; заглушка каркаса. */
export function runProbe(id: ProbeId, _config: RouterConfig, _version: RosVersion): ProbeResult {
  return { id, ok: false, hops: [], stoppedAt: null, summary: 'Проверка ещё не готова.', fix: null }
}
