import { vpnQuest } from '../../quests/vpn'
import { l2tpServerDialog } from '../dialogs/l2tp-server'
import { pppSecretDialog } from '../dialogs/ppp-secret'
import { wireguardDialog } from '../dialogs/wireguard'
import { wireguardPeerDialog } from '../dialogs/wireguard-peer'
import { pppWindow } from '../windows/ppp'
import { wireguardWindow } from '../windows/wireguard'
import type { RegistryPart } from './types'

/** VPN: WireGuard в v7, PPP и L2TP Server в обеих версиях, квест 9. */
export const vpnPart: RegistryPart = {
  windows: [wireguardWindow, pppWindow],
  dialogs: [wireguardDialog, wireguardPeerDialog, l2tpServerDialog, pppSecretDialog],
  wizards: [],
  quests: [vpnQuest('v6'), vpnQuest('v7')],
}
