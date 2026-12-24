import { arpWindow } from '../windows/arp'
import { ipScanWindow } from '../windows/ip-scan'
import { logWindow } from '../windows/log'
import { pingWindow } from '../windows/ping'
import { torchWindow } from '../windows/torch'
import { tracerouteWindow } from '../windows/traceroute'
import type { RegistryPart } from './types'

/** Инструменты: Ping, Traceroute, Torch, IP Scan, ARP, Log. */
export const toolsPart: RegistryPart = {
  windows: [pingWindow, tracerouteWindow, torchWindow, ipScanWindow, arpWindow, logWindow],
  dialogs: [],
  wizards: [],
  quests: [],
}
