import type { RosVersion } from '@/core/router/types'
import { DIALOGS, MENU, QUEST_DEFS, WINDOWS, WIZARDS } from '../config/registry'
import type { QuestId } from '@/shared/quests'
import type { DialogDef, MenuItem, QuestDef, WindowDef, WizardDef } from './types'

/** Поиск описаний по id. Опечатка в конфиге - это ошибка разработчика, поэтому падаем сразу и с именем. */
function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`WinBox: нет описания ${what}`)
  return value
}

export const windowDef = (id: string): WindowDef => must(WINDOWS.find((def) => def.id === id), `окна ${id}`)
export const dialogDef = (id: string): DialogDef => must(DIALOGS.find((def) => def.id === id), `диалога ${id}`)
export const wizardDef = (id: string): WizardDef => must(WIZARDS.find((def) => def.id === id), `мастера ${id}`)
export const questDef = (id: QuestId, version: RosVersion): QuestDef => must(QUEST_DEFS.find((def) => def.id === id && def.version === version), `квеста ${id} для ${version}`)

export const inVersion = (item: { versions?: RosVersion[] }, version: RosVersion): boolean => !item.versions || item.versions.includes(version)

export const visibleTabs = <T extends { versions?: RosVersion[] }>(def: { tabs: T[] }, version: RosVersion): T[] => def.tabs.filter((tab) => inVersion(tab, version))

export function findMenuItem(path: string[], version: RosVersion): MenuItem | undefined {
  const [first, second] = path
  const item = MENU[version].find((entry) => entry.id === first)
  return second === undefined ? item : item?.children?.find((entry) => entry.id === second)
}

/** Каким пунктом меню открывается окно или диалог: ['ip', 'firewall']. Пусто - меню до него не ведёт. */
export function menuPathTo(goal: { window: string } | { dialog: string }, version: RosVersion): string[] {
  const opens = (item: MenuItem) =>
    item.opens !== undefined && ('window' in goal ? 'window' in item.opens && item.opens.window === goal.window : 'dialog' in item.opens && item.opens.dialog === goal.dialog)
  for (const item of MENU[version]) {
    if (opens(item)) return [item.id]
    const child = item.children?.find(opens)
    if (child) return [item.id, child.id]
  }
  return []
}
