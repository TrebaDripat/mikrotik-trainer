import { careQuest } from '../../quests/care'
import { backupDialog } from '../dialogs/backup'
import { checkForUpdatesDialog } from '../dialogs/check-for-updates'
import { clockDialog } from '../dialogs/clock'
import { ntpClientDialog } from '../dialogs/ntp-client'
import { rebootDialog } from '../dialogs/reboot'
import { restoreDialog } from '../dialogs/restore'
import { routerboardDialog } from '../dialogs/routerboard'
import { filesWindow } from '../windows/files'
import { packagesWindow } from '../windows/packages'
import type { RegistryPart } from './types'

/** Уход за роутером: Files, Packages, RouterBOARD, Clock, NTP, Reboot и квест 10. */
export const carePart: RegistryPart = {
  windows: [filesWindow, packagesWindow],
  dialogs: [backupDialog, restoreDialog, checkForUpdatesDialog, routerboardDialog, clockDialog, ntpClientDialog, rebootDialog],
  wizards: [],
  quests: [careQuest('v6'), careQuest('v7')],
}
