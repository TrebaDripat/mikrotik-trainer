import { Cctv, Laptop, Printer, Router, Tv, type LucideIcon } from 'lucide-react'
import type { DeviceId } from '../logic/rooms'

export const DEVICE_ICONS: Record<DeviceId, LucideIcon> = { router: Router, camera: Cctv, printer: Printer, tv: Tv, laptop: Laptop }
