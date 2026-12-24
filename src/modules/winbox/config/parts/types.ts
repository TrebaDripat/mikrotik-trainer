import type { DialogDef, QuestDef, WindowDef, WizardDef } from '../../engine/types'

/** Кусок реестра: у каждой группы окон свой файл, поэтому над ними можно работать одновременно. */
export interface RegistryPart {
  windows: WindowDef[]
  dialogs: DialogDef[]
  wizards: WizardDef[]
  quests: QuestDef[]
}
