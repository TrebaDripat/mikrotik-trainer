import { vlanQuest } from '../../quests/vlan'
import { wifiQuest } from '../../quests/wifi'
import { securityProfileDialog } from '../dialogs/security-profile'
import { wifiChannelDialog } from '../dialogs/wifi-channel'
import { wifiConfigurationDialog } from '../dialogs/wifi-configuration'
import { wifiDatapathDialog } from '../dialogs/wifi-datapath'
import { wifiInterfaceDialog } from '../dialogs/wifi-interface'
import { wifiSecurityDialog } from '../dialogs/wifi-security'
import { wlanDialog } from '../dialogs/wlan'
import { wifiWindow } from '../windows/wifi'
import { wirelessWindow } from '../windows/wireless'
import type { RegistryPart } from './types'

/** Wireless (v6), WiFi (v7) и квесты 5, 6. */
export const wifiPart: RegistryPart = {
  windows: [wirelessWindow, wifiWindow],
  dialogs: [wlanDialog, securityProfileDialog, wifiInterfaceDialog, wifiConfigurationDialog, wifiSecurityDialog, wifiChannelDialog, wifiDatapathDialog],
  wizards: [],
  quests: [wifiQuest('v6'), wifiQuest('v7'), vlanQuest('v6'), vlanQuest('v7')],
}
