import { basePart } from './parts/base'
import { carePart } from './parts/care'
import { securePart } from './parts/secure'
import { servicesPart } from './parts/services'
import { toolsPart } from './parts/tools'
import { vpnPart } from './parts/vpn'
import { wifiPart } from './parts/wifi'

/** Все описания в одном месте. Новое окно, диалог, мастер или квест подключают в своей части (config/parts). */
const parts = [basePart, servicesPart, wifiPart, securePart, vpnPart, carePart, toolsPart]

export { MENU } from './menu'
export const WINDOWS = parts.flatMap((part) => part.windows)
export const DIALOGS = parts.flatMap((part) => part.dialogs)
export const WIZARDS = parts.flatMap((part) => part.wizards)
export const QUEST_DEFS = parts.flatMap((part) => part.quests)
