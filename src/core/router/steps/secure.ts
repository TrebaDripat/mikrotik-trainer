import { PLAN } from '@/shared/net/plan'
import { addItem, updateItem } from '../edit'
import type { RouterStep } from '../presets'
import type { ServiceName } from '../types'

/** Службы, без которых роутер настраивают мышкой спокойно. ssh остаётся на выбор ученика. */
export const SPARE_SERVICES: ServiceName[] = ['telnet', 'ftp', 'www', 'api', 'api-ssl']

const LAN_LIST = 'iface-list:1'

/** Квест 7: свой пользователь, лишние службы выключены, список LAN, вход по MAC и обнаружение только для своих. */
export const secureStep: RouterStep = (config) => {
  let next = addItem(config, 'users', { id: 'users:2', name: PLAN.adminName, group: 'full', password: PLAN.adminPassword, allowedAddress: [], disabled: false, comment: '' })
  next = updateItem(next, 'users', 'users:1', { disabled: true })
  for (const name of SPARE_SERVICES) next = updateItem(next, 'services', `service:${name}`, { disabled: true })
  next = updateItem(next, 'services', 'service:winbox', { availableFrom: [PLAN.lanNetwork] })
  next = addItem(next, 'ifaceLists', { id: LAN_LIST, name: PLAN.lanList, disabled: false, comment: '' })
  next = addItem(next, 'ifaceListMembers', { id: 'iface-list-member:1', listId: LAN_LIST, ifaceId: 'bridge:1', disabled: false, comment: '' })
  return { ...next, macAccess: { ...next.macAccess, macTelnet: 'none', macWinbox: LAN_LIST, discovery: LAN_LIST } }
}
