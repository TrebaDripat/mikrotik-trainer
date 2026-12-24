import { ifaceName } from '@/core/router/edit'
import type { IpAddress, SecurityProfile, WifiSecurity } from '@/core/router/types'
import { networkOf } from '@/shared/net/ip'
import { goodKey } from '../config/wifi-common'
import { DHCP_SETUP_PAGES } from '../config/wizards/dhcp-setup'
import { orRepair, press, wizardNext, type FindTrouble, type StepText, type Trouble } from '../engine/steps'
import type { Ctx, QuestStep, Snapshot } from '../engine/types'

/** То, что нужно сразу нескольким квестам: что считать верной записью и что сказать, если она неверная. */

/** id моста bridge-lan во всех квестах после первого. */
export const BRIDGE = 'bridge:1'

const OPEN = 'Открой запись двойным щелчком'

// ---------- адрес роутера ----------

/** Что не так с адресом, который ученик дал роутеру. why - почему нужен именно этот интерфейс. */
export function addressError(item: IpAddress, { config }: Ctx, want: { address: string; ifaceId: string | undefined; why: string }): string | null {
  const [ip, prefix] = item.address.split('/')
  const [wantedIp, wantedPrefix] = want.address.split('/')
  if (ip !== wantedIp) return `В списке адрес ${item.address}, а нужен ${want.address}. ${OPEN} и поправь.`
  if (item.ifaceId !== want.ifaceId) return `Адрес висит на ${ifaceName(config, item.ifaceId)}, а нужен на ${ifaceName(config, want.ifaceId ?? '')}: ${want.why}. ${OPEN} и смени Interface.`
  if (prefix !== wantedPrefix) return `У адреса маска /${prefix}, поэтому роутер видит не ту сеть. ${OPEN}, впиши ${want.address} и очисти Network.`
  if (item.network !== networkOf(want.address)?.split('/')[0]) return `В поле Network осталась старая сеть. ${OPEN}, очисти это поле и нажми OK: роутер посчитает сам.`
  return null
}

// ---------- правила firewall ----------

/** Включённый квадратик «!». Своего шага у него нет, поэтому ведём не править правило, а создать его заново. */
export const TURNED: Pick<Trouble, 'text' | 'fix'> = { fix: 'remove', text: 'В правиле включён квадратик «!», а он переворачивает условие: «всё, кроме этого». Проще удалить правило красным минусом и создать заново.' }

// ---------- раздача адресов ----------

const wizardPage = (s: Snapshot) => s.windows.find((w) => w.key === 'wizard:dhcp-setup')?.tab

/** Открыть мастер DHCP Setup. Если он уже отработал, но с ошибкой, шаг ведёт к записи, которую надо поправить. */
export const openSetup = (find: FindTrouble, texts: StepText): QuestStep =>
  orRepair(
    press('open-setup', 'win:dhcp-server/dhcp/btn:dhcp-setup', (s) => ![undefined, 'done'].includes(wizardPage(s)), texts),
    find,
  )

export const nextPage = (page: string, texts: StepText): QuestStep => wizardNext('dhcp-setup', DHCP_SETUP_PAGES, page, texts)

/** Мастер отработал: его последнее окно надо закрыть, иначе оно останется поверх остальных. */
export const closeSetup = (texts: StepText): QuestStep => press('finish', 'wiz:dhcp-setup/btn:ok', (s) => wizardPage(s) !== 'done', texts)

/** Сервер, сеть и пул, которые создаёт мастер. pool - если он должен быть ровно таким. */
export function handout(want: { ifaceId: (ctx: Ctx) => string | undefined; network: string; gateway: string; pool?: string }) {
  const { network, gateway } = want
  const serverOn = ({ config }: Ctx, ifaceId: string | undefined) => config.dhcpServers.find((server) => server.ifaceId === ifaceId)
  const trouble: FindTrouble = (ctx) => {
    const { config } = ctx
    const ifaceId = want.ifaceId(ctx)
    const server = serverOn(ctx, ifaceId) ?? config.dhcpServers.find((item) => item.ifaceId !== BRIDGE)
    if (!server) return null
    const wrongServer = (fix: Trouble['fix'], text: string): Trouble => ({ list: 'win:dhcp-server/dhcp', id: server.id, fix, text })
    const again = 'Выдели его, нажми красный минус и пройди мастер ещё раз.'
    if (server.ifaceId !== ifaceId) return wrongServer('remove', `Сервер создан на ${ifaceName(config, server.ifaceId)}, а нужен на ${ifaceName(config, ifaceId ?? '')}: там живут те, кому он раздаёт адреса. ${again}`)
    if (server.disabled) return wrongServer('enable', 'Сервер выключен, строка серая. Выдели её и нажми синюю галочку.')

    const net = config.dhcpNetworks.find((item) => item.address === network && !item.disabled)
    if (!net) return wrongServer('remove', `На вкладке Networks нет сети ${network}: устройства не узнают ни шлюз, ни DNS. Проще начать заново. Сервер мешает мастеру: ${again.toLowerCase()}`)
    const wrongNetwork = (key: 'gateway' | 'dnsServers', text: string): Trouble => ({ list: 'win:dhcp-server/networks', id: net.id, fix: 'open', field: { dialog: 'dhcp-network', key, value: gateway }, text })
    if (net.gateway !== gateway) return wrongNetwork('gateway', `На вкладке Networks в поле Gateway стоит ${net.gateway || 'пустота'}, а роутер живёт на ${gateway}. Открой строку двойным щелчком и поправь.`)
    if (net.dnsServers !== gateway) return wrongNetwork('dnsServers', `На вкладке Networks в поле DNS Servers стоит ${net.dnsServers || 'пустота'}, а спрашивать будем сам роутер: ${gateway}. Открой строку двойным щелчком и поправь.`)

    const pool = config.pools.find((item) => item.id === server.poolId)
    if (!pool) return wrongServer('remove', `У сервера не выбран пул, новым устройствам он ничего не даст. ${again}`)
    if (want.pool === undefined || pool.ranges === want.pool) return null
    return { list: 'win:pool/pools', id: pool.id, fix: 'open', field: { dialog: 'pool', key: 'ranges', value: want.pool }, text: `В пуле ${pool.name} сейчас ${pool.ranges}, а нужно ${want.pool}. Поправь его в IP > Pool.` }
  }
  return { trouble, ready: (ctx: Ctx) => serverOn(ctx, want.ifaceId(ctx)) !== undefined && trouble(ctx) === null }
}

// ---------- Wi-Fi ----------

/** Имя сети годится любое, кроме заводского: по нему видно марку роутера. Недостёртое заводское тоже не в счёт. */
export const ownName = (ssid: string | null): boolean => ssid !== null && ssid.trim() !== '' && !'MikroTik'.startsWith(ssid)

/** Защита настроена: v6 - профиль Security Profiles, v7 - профиль Security. */
export const isProfile = (item: SecurityProfile): boolean => item.mode === 'dynamic keys' && item.authTypes.includes('WPA2 PSK') && goodKey(item.wpa2Key)
export const isSecurity = (item: WifiSecurity): boolean => !item.disabled && item.authTypes.some((type) => type === 'WPA2 PSK' || type === 'WPA3 PSK') && goodKey(item.passphrase)
