import { ifaceById, ifaceName, isIfaceVisible, parseVlanIds } from '@/core/router/edit'
import { stateBefore } from '@/core/router/presets'
import { effectiveWifi } from '@/core/router/runtime'
import type { CollectionKey, Iface, Item, ItemOf, RosVersion, RouterConfig, VlanIface, WifiIface, WlanIface } from '@/core/router/types'
import { PLAN } from '@/shared/net/plan'
import { goodKey } from '../config/wifi-common'
import { among, type FindTrouble } from '../engine/steps'
import type { Ctx } from '../engine/types'
import { addressError, BRIDGE, handout, isProfile, isSecurity, ownName } from './shared'

/** Записи квеста 6: какая верная, а если верной нет - что ученик сделал не так. Сам квест - в vlan.ts. */

/** Порт про запас под ещё одну точку доступа: посылки гостей уходят туда с наклейкой. */
export const TRUNK = 'ether5'
const TAG: number = PLAN.guestVlan
/** Номер на наклейке гостей, как его пишут в полях WinBox. */
export const VLAN = String(TAG)
const { bridgeName, guestVlanName } = PLAN

const idsOf = (config: RouterConfig) => new Set(Object.values(config).flatMap((items) => (Array.isArray(items) ? (items as Item[]).map((item) => item.id) : [])))
const START: Record<RosVersion, Set<string>> = { v6: idsOf(stateBefore('vlan', 'v6')), v7: idsOf(stateBefore('vlan', 'v7')) }
/** Только то, чего не было на старте: домашние записи квест не трогает и не проверяет. */
const mine = <K extends CollectionKey>(key: K) => ({ config, version }: Ctx) => (config[key] as ItemOf<K>[]).filter((item) => !START[version].has(item.id))

// ---------- пароль и имя ----------

const SAME_KEY = 'У гостей тот же пароль, что и дома. Тогда гость просто войдёт в домашнюю сеть, и отдельная теряет смысл. Впиши другой.'
export const guestKey = (key: string): boolean => goodKey(key) && key !== PLAN.wifiPassword
export const guestName = (ssid: string | null): boolean => ownName(ssid) && ssid !== PLAN.ssid
const nameError = (ssid: string | null): string | null => {
  if (guestName(ssid)) return null
  return ssid === PLAN.ssid ? 'Имя сети такое же, как дома, и телефоны решат, что это одна сеть. Дай гостевой своё имя в SSID.' : 'У гостевой сети нет своего имени. Открой запись и впиши его в SSID.'
}

export const profiles = among('win:wireless/security-profiles', mine('securityProfiles'), (item) => {
  if (!isProfile(item)) return 'Профиль для гостей есть, но защита в нём не готова. Нужны Mode dynamic keys, галочка WPA2 PSK и пароль не короче 8 символов.'
  return item.wpa2Key === PLAN.wifiPassword ? SAME_KEY : null
})

export const securities = among('win:wifi/security', mine('wifiSecurities'), (item) => {
  if (!isSecurity(item)) return 'Профиль для гостей есть, но защита в нём не готова. Нужны галочки WPA2 PSK и WPA3 PSK и пароль не короче 8 символов.'
  return item.passphrase === PLAN.wifiPassword ? SAME_KEY : null
})

// ---------- v7: Datapath и Configuration ----------

export const datapaths = among('win:wifi/datapath', mine('wifiDatapaths'), (item) => {
  if (item.bridgeId !== BRIDGE) return `Datapath для гостей не ведёт в ${bridgeName}, и точка не попадёт в мост. Поправь поле Bridge.`
  if (item.vlanId === null) return `Поле VLAN ID пустое: посылки гостей пойдут без наклейки, прямо в домашнюю сеть, к камере. Впиши ${VLAN}.`
  return item.vlanId === TAG ? null : `В VLAN ID стоит ${item.vlanId}, а дальше все ждут наклейку ${VLAN}. Поправь.`
})

export const cards = among('win:wifi/configuration', mine('wifiConfigurations'), (item, ctx) => {
  if ((item.mode ?? 'ap') !== 'ap') return `В Mode стоит ${item.mode}, а к гостевой сети подключаются. Нужен ap.`
  if (nameError(item.ssid)) return nameError(item.ssid)
  if (item.securityId === null) return 'В карточке гостей не выбран Security, и сеть получится без пароля. Открой карточку, вкладка Security.'
  if (item.securityId !== securities.good(ctx)?.id) return 'В карточке гостей чужой пароль. Открой её, вкладка Security, и выбери профиль для гостей.'
  return item.datapathId === datapaths.good(ctx)?.id ? null : 'В карточке гостей не тот Datapath, и они попадут не в свою сеть. Открой её, вкладка Datapath, и выбери профиль для гостей.'
})

// ---------- гостевая точка ----------

const virtual = <T extends Iface>(kind: T['kind']) => (ctx: Ctx) => mine('ifaces')(ctx).filter((iface): iface is T => iface.kind === kind && isIfaceVisible(iface, ctx.version))

function masterError({ config }: Ctx, { masterId }: WlanIface | WifiIface, radio: string) {
  const master = ifaceById(config, masterId ?? '')
  if (!master) return `Поле Master Interface пустое, и точке не на чем работать. Открой её и выбери ${radio}.`
  if (!master.disabled) return null
  if (master.id === radio) return { id: radio, fix: 'enable' as const, text: `Гостевая точка живёт на ${radio}, а это радио выключено. Включи его синей галочкой.` }
  return `Точка живёт на ${master.name}, а это радио выключено, и сеть никто не увидит. Поставь Master Interface: ${radio}.`
}

const pointsV6 = among<WlanIface>('win:wireless/wifi-interfaces', virtual<WlanIface>('wlan'), (iface, ctx) => {
  if (iface.mode !== 'ap bridge') return `В Mode стоит ${iface.mode}, а к гостевой сети подключаются. Нужен ap bridge.`
  if (nameError(iface.ssid)) return nameError(iface.ssid)
  if (iface.securityProfileId === 'sec-profile:default') return 'Гостевая сеть получилась без пароля: в Security Profile остался default. Выбери профиль для гостей.'
  if (iface.securityProfileId !== profiles.good(ctx)?.id) return 'У гостевой точки чужой пароль. Выбери в Security Profile профиль для гостей.'
  if (iface.vlanMode !== 'no tag') return `В VLAN Mode стоит ${iface.vlanMode}: одну наклейку поклеит точка, вторую — мост, и посылка заблудится. Верни no tag.`
  return masterError(ctx, iface, 'wlan1')
})

const pointsV7 = among<WifiIface>('win:wifi/wifi', virtual<WifiIface>('wifi'), (iface, ctx) => {
  const noMaster = masterError(ctx, iface, 'wifi1')
  if (noMaster) return noMaster
  const { mode, ssid, security, datapath } = effectiveWifi(ctx.config, iface)
  if (mode === 'ap' && guestName(ssid) && security?.id === securities.good(ctx)?.id && datapath?.id === datapaths.good(ctx)?.id) return null
  if (iface.configurationId !== cards.good(ctx)?.id) return 'Точка есть, но не знает, какая она: ни имени, ни пароля гостей. Открой её, вкладка Configuration, и выбери карточку для гостей.'
  return { fix: 'remove', text: 'Карточка выбрана верно, но прямо в точке вписано что-то своё, а оно важнее карточки. Проще удалить точку красным минусом и создать заново.' }
})

const byVersion = (ctx: Ctx) => (ctx.version === 'v6' ? pointsV6 : pointsV7)
export const pointTrouble: FindTrouble = (ctx) => byVersion(ctx).trouble(ctx)
/** Готовая гостевая точка: wlan-guest в v6, wifi-guest в v7. */
export const guestPoint = (ctx: Ctx): Iface | undefined => byVersion(ctx).good(ctx)

// ---------- мост ----------

/** Только v6: в v7 порт добавляет Datapath. */
export const ports = among('win:bridge/ports', (ctx) => ctx.config.bridgePorts.filter((port) => port.ifaceId === guestPoint(ctx)?.id), (port, { config }) => {
  const name = ifaceName(config, port.ifaceId)
  if (port.bridgeId !== BRIDGE) return `Порт ${name} записан не в тот мост. Нужен ${bridgeName}.`
  if (port.pvid !== TAG) return `Порт ${name} в мосту, но PVID у него ${port.pvid}. Наклейку ${VLAN} никто не поклеит, и гости окажутся в одной сети с камерой. Открой запись, вкладка VLAN.`
  return port.frameTypes === 'admit only VLAN tagged' ? 'Порт ждёт посылок уже с наклейкой, а телефоны шлют без неё, и мост их выбросит. На вкладке VLAN верни Frame Types: admit all.' : null
})

export const rows = among('win:bridge/vlans', mine('bridgeVlans'), (row, ctx) => {
  const point = guestPoint(ctx)
  const at = (ids: string[]) => point !== undefined && ids.includes(point.id)
  if (!parseVlanIds(row.vlanIds)?.includes(TAG)) return `В записи VLAN ${row.vlanIds}, а гостям клеим наклейку ${VLAN}. Поправь VLAN IDs.`
  if (!row.tagged.includes(BRIDGE)) return `В Tagged нет самого ${bridgeName}, а это дверь к роутеру. Без неё посылки гостей до него не дойдут: ни адреса, ни интернета. Открой запись и добавь.`
  if (!row.tagged.includes(TRUNK)) return `В Tagged не хватает ${TRUNK}: точка доступа на этом проводе останется без гостевой сети.`
  const both = row.untagged.find((id) => row.tagged.includes(id))
  if (both) return `${ifaceName(ctx.config, both)} стоит и в Tagged, и в Untagged. Наклейку либо оставляют, либо снимают: убери лишнее.`
  if (ctx.version === 'v6' && at(row.tagged)) return `${point!.name} попал в Tagged, и телефон получит посылку с наклейкой, которую не поймёт. Его место в Untagged.`
  if (ctx.version === 'v7' && at(row.untagged)) return `${point!.name} попал в Untagged, а наклейкой у него занимается Datapath. Убери его отсюда: в Tagged он встанет сам.`
  return null
})

export const isFiltering = ({ config }: Ctx): boolean => config.ifaces.some((iface) => iface.id === BRIDGE && iface.kind === 'bridge' && iface.vlanFiltering)

const TOO_EARLY =
  'VLAN Filtering уже включён, а до него ещё далеко. Здесь ничего не сломалось: ноутбук и роутер разговаривают без наклеек. А на рабочей сети так теряют связь с роутером. Сними галочку в окне моста, вернёмся к ней в конце.'
/** Подсказка этапа до последнего: своя ошибка важнее, потом - поспешно включённый VLAN Filtering. */
export const sayOrTooEarly = (find: FindTrouble) => (ctx: Ctx): string | null => find(ctx)?.text ?? (isFiltering(ctx) ? TOO_EARLY : null)

// ---------- роутер в гостевой сети ----------

export const vlans = among<VlanIface>('win:interfaces/interface', (ctx) => mine('ifaces')(ctx).filter((iface) => iface.kind === 'vlan'), (iface, { config }) => {
  if (iface.vlanId !== TAG) return `У ${iface.name} VLAN ID ${iface.vlanId}, а на посылках гостей наклейка ${VLAN}: этот интерфейс их не заметит.`
  return iface.parentId === BRIDGE ? null : `${iface.name} висит на ${ifaceName(config, iface.parentId)}, а гости приходят через мост. Поставь Interface: ${bridgeName}.`
})

export const addresses = among('win:addresses/list', mine('addresses'), (item, ctx) =>
  addressError(item, ctx, { address: PLAN.guestAddress, ifaceId: vlans.good(ctx)?.id, why: `гости стучатся туда, а через ${bridgeName} ходят домашние, без наклейки` }),
)

export const lease = handout({ ifaceId: (ctx) => vlans.good(ctx)?.id, network: PLAN.guestNetwork, gateway: PLAN.guestGateway })

/** Запрет гостям ходить в дом. */
export const walls = among('win:firewall/filter', mine('filter'), (rule, ctx) => {
  const guests = vlans.good(ctx)?.id
  if (rule.chain !== 'forward') return `Правило стоит в ${rule.chain}, а гость идёт сквозь роутер, к ноутбуку или камере. Поставь Chain: forward.`
  if (rule.action !== 'drop' && rule.action !== 'reject') return `В Action стоит ${rule.action}, а гостей надо остановить: нужен drop.`
  if (rule.inIfaceId === BRIDGE && rule.outIfaceId === guests) return 'Направление перепутано: это правило не пускает дом к гостям, а гостей в дом пускает. Поменяй In. Interface и Out. Interface местами.'
  if (rule.inIfaceId !== guests) return `В In. Interface должен стоять ${guestVlanName}: запрет только для тех, кто пришёл от гостей.`
  if (rule.outIfaceId === '') return `Поле Out. Interface пустое, и гостям закрыто всё, даже интернет. Поставь ${bridgeName}.`
  if (rule.outIfaceId !== BRIDGE) return `В Out. Interface стоит ${ifaceName(ctx.config, rule.outIfaceId)}, а закрываем мы дом: ${bridgeName}.`
  const narrow = [rule.protocol, rule.srcAddress, rule.dstAddress].some(Boolean) || [rule.connectionState, rule.connectionNatState, rule.not].some((list) => list.length > 0)
  return narrow ? { fix: 'remove', text: 'В правиле есть лишние условия, и часть пакетов пройдёт мимо него. Проще удалить его красным минусом и создать заново: только In. Interface и Out. Interface.' } : null
})
