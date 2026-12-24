import { dhcpQuest } from '../../quests/dhcp'
import { forwardQuest } from '../../quests/forward'
import { natQuest } from '../../quests/nat'
import { dhcpLeaseDialog } from '../dialogs/dhcp-lease'
import { dhcpNetworkDialog } from '../dialogs/dhcp-network'
import { dhcpServerDialog } from '../dialogs/dhcp-server'
import { filterRuleDialog } from '../dialogs/filter-rule'
import { natRuleDialog } from '../dialogs/nat-rule'
import { poolDialog } from '../dialogs/pool'
import { dhcpServerWindow } from '../windows/dhcp-server'
import { firewallWindow } from '../windows/firewall'
import { poolWindow } from '../windows/pool'
import { dhcpSetupWizard } from '../wizards/dhcp-setup'
import type { RegistryPart } from './types'

/** IP > DHCP Server, Pool, Firewall и квесты 2, 3, 4. */
export const servicesPart: RegistryPart = {
  windows: [dhcpServerWindow, poolWindow, firewallWindow],
  dialogs: [dhcpServerDialog, dhcpNetworkDialog, dhcpLeaseDialog, poolDialog, natRuleDialog, filterRuleDialog],
  wizards: [dhcpSetupWizard],
  quests: [dhcpQuest('v6'), dhcpQuest('v7'), natQuest('v6'), natQuest('v7'), forwardQuest('v6'), forwardQuest('v7')],
}
