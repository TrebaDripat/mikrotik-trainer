import type { RosVersion, RouterConfig } from '@/core/router/types'
import type { ProbeResult } from '../types'
import type { World } from '../world'

/** Проверка, которая появляется на схеме, только когда ученик взялся за её тему. */
export interface ExtraProbe {
  /** Есть ли уже что проверять. Пока VPN не трогали, узел из-за него серым не становится. */
  applies: (config: RouterConfig, version: RosVersion) => boolean
  run: (world: World) => ProbeResult
}
