import { BrickWallFire, EthernetPort, Globe, Landmark, Monitor, Router, type LucideIcon } from 'lucide-react'
import type { NodeId } from '../logic/faults'

export const NODE_ICONS: Record<NodeId, LucideIcon> = { pc: Monitor, port: EthernetPort, router: Router, firewall: BrickWallFire, isp: Landmark, target: Globe }
