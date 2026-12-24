import { natQuest } from '../../quests/nat'
import { natRuleDialog } from '../dialogs/nat-rule'
import { firewallWindow } from '../windows/firewall'
import type { RegistryPart } from './types'

/** IP > DHCP Server, Pool, Firewall и квесты 2, 3, 4. */
export const servicesPart: RegistryPart = {
  windows: [firewallWindow],
  dialogs: [natRuleDialog],
  wizards: [],
  quests: [natQuest('v6'), natQuest('v7')],
}
