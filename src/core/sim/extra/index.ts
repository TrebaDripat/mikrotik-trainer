import { guestSpeed } from './guest-speed'
import { routerCare } from './router-care'
import { routerClosed } from './router-closed'
import type { ExtraProbe } from './types'
import { vpnCamera } from './vpn-camera'

export type ExtraProbeId = 'router-closed' | 'guest-speed' | 'vpn-camera' | 'router-care'

export const EXTRA_PROBES: Record<ExtraProbeId, ExtraProbe> = {
  'router-closed': routerClosed,
  'guest-speed': guestSpeed,
  'vpn-camera': vpnCamera,
  'router-care': routerCare,
}
