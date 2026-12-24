import { queueQuest } from '../../quests/queue'
import { secureQuest } from '../../quests/secure'
import { discoverySettingsDialog } from '../dialogs/discovery-settings'
import { ifaceListDialog } from '../dialogs/iface-list'
import { ifaceListMemberDialog } from '../dialogs/iface-list-member'
import { macPingServerDialog } from '../dialogs/mac-ping-server'
import { macTelnetServerDialog } from '../dialogs/mac-telnet-server'
import { macWinboxServerDialog } from '../dialogs/mac-winbox-server'
import { serviceDialog } from '../dialogs/service'
import { simpleQueueDialog } from '../dialogs/simple-queue'
import { userDialog } from '../dialogs/user'
import { ifaceListsWindow } from '../windows/iface-lists'
import { macServerWindow } from '../windows/mac-server'
import { neighborsWindow } from '../windows/neighbors'
import { queuesWindow } from '../windows/queues'
import { servicesWindow } from '../windows/services'
import { usersWindow } from '../windows/users'
import type { RegistryPart } from './types'

/** Защита роутера и скорость: Users, Services, Interface List, MAC Server, Neighbors, Queues и квесты 7 и 8. */
export const securePart: RegistryPart = {
  windows: [usersWindow, servicesWindow, ifaceListsWindow, neighborsWindow, macServerWindow, queuesWindow],
  dialogs: [userDialog, serviceDialog, ifaceListDialog, ifaceListMemberDialog, discoverySettingsDialog, macTelnetServerDialog, macWinboxServerDialog, macPingServerDialog, simpleQueueDialog],
  wizards: [],
  quests: [secureQuest('v6'), secureQuest('v7'), queueQuest('v6'), queueQuest('v7')],
}
