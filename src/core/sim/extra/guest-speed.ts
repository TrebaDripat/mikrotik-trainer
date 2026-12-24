import { ifaceName } from '@/core/router/edit'
import { parseSpeed, speedInWords, speedText } from '@/core/router/speed'
import type { FilterRule, SimpleQueue } from '@/core/router/types'
import { inCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { addressTrouble } from '../hosts'
import { answerTo, SITE, step, WAN } from '../path'
import { misses, type Packet } from '../rules'
import type { ProbeResult } from '../types'
import type { World } from '../world'
import type { ExtraProbe } from './types'

const id = 'guest-speed'
const QUEUES = 'Queues > Simple Queues'
/** Меньше этого лимит ставят только по ошибке: забыли букву M или k. */
const TINY = 64_000

const covers = ({ target }: SimpleQueue, address: string, ifaceId: string) => target === ifaceId || inCidr(address, target)

/** Правило, которое отправит разговор гостя короткой дорогой, мимо очередей. Порядок правил тот же, что у Firewall. */
function fasttrack(world: World, address: string, ifaceId: string): FilterRule | null {
  const first: Packet = { src: address, dst: SITE.dst, protocol: 'tcp', srcPort: 51514, dstPort: SITE.dstPort, inIfaceId: ifaceId, outIfaceId: WAN, state: 'new', natState: [] }
  const answer = answerTo(first, ['srcnat'])
  const next: Packet = { ...first, state: 'established', natState: ['srcnat'] }
  for (const packet of [first, answer, next]) {
    const rule = world.config.filter.find((item) => !item.disabled && item.action !== 'log' && misses(item, 'forward', packet, world).length === 0)
    if (rule?.action === 'fasttrack connection') return rule
  }
  return null
}

function run(world: World): ProbeResult {
  const { config, runtime } = world
  const { address, serviceIfaceId } = runtime.hosts.guest
  const noGuest = addressTrouble(world, 'guest')
  if (noGuest) return { id, ok: false, hops: [{ node: noGuest.node, note: noGuest.note, ok: false }], stoppedAt: noGuest.node, summary: noGuest.summary, fix: noGuest.fix }
  const guest = address ?? ''
  const start = step('guest', 'Гость качает большой файл.')
  const free = (note: string, summary: string, fix: string): ProbeResult => ({ id, ok: false, hops: [start, { node: 'router', note, ok: false }], stoppedAt: 'router', summary, fix })

  const mine = config.queues.filter((queue) => covers(queue, guest, serviceIfaceId ?? ''))
  // Очереди читают сверху вниз, работает первая подходящая.
  const queue = mine.find((item) => !item.disabled)
  if (!queue) {
    const [off] = mine
    if (off) return free('Очередь выключена.', `Очередь ${off.name} выключена, и гость качает на полной скорости.`, `${QUEUES}: выдели ${off.name} и нажми синюю галочку.`)
    const [other] = config.queues
    if (!other) return free('Очередей нет.', 'Скорость гостей никто не ограничивает: гость займёт весь канал.', `${QUEUES} > «+»: Target ${PLAN.guestNetwork}, Max Limit ${PLAN.guestSpeed} в обе стороны.`)
    const target = config.ifaces.some((iface) => iface.id === other.target) ? ifaceName(config, other.target) : other.target
    return free('Очередь поймала не того.', `Очередь ${other.name} следит за ${target}, а гость живёт на ${guest}. Его она не касается.`, `${QUEUES}, ${other.name}: Target ${PLAN.guestNetwork}.`)
  }

  const upload = parseSpeed(queue.uploadLimit) ?? 0
  const download = parseSpeed(queue.downloadLimit) ?? 0
  if (!upload || !download) {
    const [side, what] = !download ? ['Target Download', 'скачивать'] : ['Target Upload', 'отправлять']
    const both = !upload && !download
    return free('Лимит не стоит.', both ? `Очередь ${queue.name} есть, но в ней везде unlimited: она никого не держит.` : `В очереди ${queue.name} закрыта только одна сторона: ${what} гость может на полной скорости.`, `${QUEUES}, ${queue.name}: Max Limit ${PLAN.guestSpeed}${both ? ' в обеих колонках' : ` в колонке ${side}`}.`)
  }
  const least = Math.min(upload, download)
  if (least < TINY) return free('Лимит слишком мал.', `Max Limit ${speedText(least)} — это ${speedInWords(least)}: с такой скоростью у гостя не откроется ничего. Похоже, потерялась буква M.`, `${QUEUES}, ${queue.name}: Max Limit ${PLAN.guestSpeed}.`)

  const bypass = fasttrack(world, guest, serviceIfaceId ?? '')
  if (bypass) {
    return free('FastTrack ведёт гостя мимо очереди.', `Очередь ${queue.name} стоит верно, но гость идёт мимо неё: правило fasttrack connection пускает соединения короткой дорогой.`, `IP > Firewall > Filter Rules: выдели правило #${config.filter.indexOf(bypass)} fasttrack connection и нажми красный крестик. Процессор роутера станет занят сильнее.`)
  }

  const limits = upload === download ? `${speedInWords(download)} в каждую сторону` : `${speedInWords(download)} на скачивание и ${speedInWords(upload)} на отправку`
  return {
    id,
    ok: true,
    hops: [start, step('router', `Пакеты прошли через очередь ${queue.name}: ${limits}.`), step('internet', 'Остальной канал свободен для офиса.')],
    stoppedAt: null,
    summary: `Очередь ${queue.name} держит гостя: ${limits}. Больше он не займёт, сколько бы ни качал.`,
    fix: null,
  }
}

export const guestSpeed: ExtraProbe = { applies: (config) => config.queues.length > 0, run }
