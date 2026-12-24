import { baseQuest } from '../../quests/base'
import { addressDialog } from '../dialogs/address'
import { bridgeDialog } from '../dialogs/bridge'
import { bridgePortDialog } from '../dialogs/bridge-port'
import { bridgeVlanDialog } from '../dialogs/bridge-vlan'
import { dhcpClientDialog } from '../dialogs/dhcp-client'
import { dnsDialog } from '../dialogs/dns'
import { etherDialog } from '../dialogs/ether'
import { routeDialog } from '../dialogs/route'
import { vlanDialog } from '../dialogs/vlan'
import { addressesWindow } from '../windows/addresses'
import { bridgeWindow } from '../windows/bridge'
import { dhcpClientWindow } from '../windows/dhcp-client'
import { interfacesWindow } from '../windows/interfaces'
import { routesWindow } from '../windows/routes'
import type { RegistryPart } from './types'

/** Interfaces, Bridge, IP > Addresses, DHCP Client, DNS, Routes и квест 1. */
export const basePart: RegistryPart = {
  windows: [interfacesWindow, bridgeWindow, addressesWindow, dhcpClientWindow, routesWindow],
  dialogs: [etherDialog, bridgeDialog, bridgePortDialog, bridgeVlanDialog, vlanDialog, addressDialog, dhcpClientDialog, dnsDialog, routeDialog],
  wizards: [],
  quests: [baseQuest('v6'), baseQuest('v7')],
}
