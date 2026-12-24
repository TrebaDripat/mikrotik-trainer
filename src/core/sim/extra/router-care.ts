import { bootVersions, runningVersion } from '@/core/router/firmware'
import { addressKind, parseIp } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import type { Trouble } from '../hosts'
import { routerToInternet, step, wanTrouble, type Goal, type Leg } from '../path'
import type { ProbeHop, ProbeResult } from '../types'
import { ipOf, liveAddresses, type World } from '../world'
import type { ExtraProbe } from './types'

const trouble = (note: string, summary: string, fix: string): Trouble => ({ node: 'router', note, summary, fix })
const isName = (text: string) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(text)

/** Достаёт ли сам роутер до сервера в интернете. Имя он сначала спрашивает у DNS. */
export function routerReaches(world: World, server: string, service: Pick<Goal, 'protocol' | 'dstPort'>): Leg {
  const nowhere = (summary: string, fix: string): Leg => ({ hops: [], trouble: trouble(`До ${server} не добраться.`, summary, fix) })
  if (parseIp(server) !== null) {
    if (addressKind(server) !== 'public') return nowhere(`${server} — серый адрес, а отвечать по нему в этой сети некому.`, `Впиши сервер из интернета, например ${PLAN.ntpServer}.`)
    return routerToInternet(world, { ...service, dst: server, name: server })
  }
  if (!isName(server)) return nowhere(`«${server}» не похоже ни на имя, ни на адрес.`, `Впиши сервер из интернета, например ${PLAN.ntpServer}.`)
  // Без адреса от провайдера нет и DNS: называем причину, а не следствие.
  const noAddress = wanTrouble(world)
  if (noAddress) return { hops: [], trouble: noAddress }
  const own = liveAddresses(world).map((item) => ipOf(item.address))
  const [dns] = world.runtime.dnsServers.filter((item) => !own.includes(item))
  if (!dns) return nowhere(`Роутер не знает ни одного DNS-сервера и не может узнать адрес ${server}.`, `IP > DNS: впиши в Servers, например, ${PLAN.publicDns}.`)
  const asked = routerToInternet(world, { dst: dns, protocol: 'udp', dstPort: 53, name: dns })
  // Настоящий адрес сервера здесь не важен: дорога до любого белого адреса одна.
  return asked.trouble ? asked : routerToInternet(world, { ...service, dst: PLAN.siteAddress, name: server })
}

/** Сверяются ли часы по сети. trouble null - время верное. */
export function askTime(world: World): Leg {
  const { enabled, servers } = world.config.ntp
  const where = world.version === 'v6' ? 'System > SNTP Client' : 'System > NTP Client'
  const [server] = servers
  const stop = (note: string, summary: string, fix: string): Leg => ({ hops: [], trouble: trouble(note, summary, fix) })
  if (!enabled) return stop('Часы никто не сверяет.', 'Роутер не сверяет часы, и время в журнале будет выдуманным.', `${where}: поставь галочку Enabled и впиши ${PLAN.ntpServer}.`)
  if (!server) return stop('Спросить время не у кого.', 'Сверка часов включена, но ни одного сервера не вписано.', `${where}: впиши ${PLAN.ntpServer}.`)
  return routerReaches(world, server, { protocol: 'udp', dstPort: 123 })
}

function firmwareTrouble({ config, version }: World): Trouble | null {
  const { system, boot } = config.firmware
  const { current, upgrade } = bootVersions(config.firmware, version)
  const board = version === 'v6' ? 'Routerboard' : 'RouterBOARD'
  if (system === 'downloaded') return trouble('Новая RouterOS ждёт перезагрузки.', 'Новая RouterOS скачана, но ещё не установлена: она встанет при перезагрузке.', 'System > Reboot.')
  if (system === 'old') return trouble(`RouterOS ${runningVersion(config.firmware, version)} устарела.`, 'Копия есть, часы верные, а RouterOS старая: найденные в ней дыры остались открытыми.', 'System > Packages > Check For Updates: прочитай список изменений и нажми Download&Install.')
  if (boot === 'staged') return trouble('Загрузчик ждёт перезагрузки.', `Загрузчик ${upgrade} стоит в очереди и начнёт работать после перезагрузки.`, 'System > Reboot.')
  if (boot === 'old') return trouble(`Загрузчик остался ${current}.`, `RouterOS уже ${upgrade}, а загрузчик ещё ${current}: он сам не обновляется.`, `System > ${board}: нажми Upgrade, потом System > Reboot.`)
  return null
}

/** Ухожен ли роутер. Говорим о том, чего не хватает первым: копия, часы, RouterOS, загрузчик. */
export const routerCare: ExtraProbe = {
  applies: ({ files, ntp, firmware }) => files.some((file) => file.type === 'backup') || ntp.enabled || firmware.system !== 'old',
  run: (world) => {
    const id = 'router-care'
    const { config, version } = world
    const fail = (hops: ProbeHop[], found: Trouble): ProbeResult => ({ id, ok: false, hops: [...hops, { node: found.node, note: found.note, ok: false }], stoppedAt: found.node, summary: found.summary, fix: found.fix })
    const copy = config.files.find((file) => file.type === 'backup')
    if (!copy) return fail([], trouble('Копии настроек нет.', 'Сгорит роутер или ошибёшься при обновлении — и всё придётся настраивать заново: копии нет.', 'Files > Backup: впиши Name и Password.'))
    const clock = askTime(world)
    if (clock.trouble) return fail(clock.hops, clock.trouble)
    const hops = clock.hops.slice(0, 2)
    const old = firmwareTrouble(world)
    if (old) return fail(hops, old)
    const fresh = runningVersion(config.firmware, version)
    return { id, ok: true, hops: [...hops, step('router', `Часы сверены, RouterOS и загрузчик ${fresh}.`)], stoppedAt: null, summary: `Копия ${copy.name} есть, часы сверяются с ${config.ntp.servers[0]}, RouterOS и загрузчик свежие: ${fresh}.`, fix: null }
  },
}
