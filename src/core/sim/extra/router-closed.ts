import { ifaceName } from '@/core/router/edit'
import type { FilterRule } from '@/core/router/types'
import { inCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'
import { ruleName, whyNotFired } from '../explain'
import { addressTrouble, type Trouble } from '../hosts'
import { step, WAN, wanTrouble } from '../path'
import { applyDstNat, runFilter, type AnyRule, type Packet } from '../rules'
import type { MapNodeId, ProbeResult } from '../types'
import { routerIpOn, type World } from '../world'
import type { ExtraProbe } from './types'

const id = 'router-closed'
const FILTER = 'IP > Firewall > Filter Rules'
const WINBOX = 'service:winbox'

/** Дверь в сам роутер: включённая служба или DNS, который отвечает всем. */
interface Door {
  label: string
  protocol: 'tcp' | 'udp'
  port: number
}

const doorsOf = ({ config }: World): Door[] => [
  ...config.services.filter((service) => !service.disabled).map(({ name, port }): Door => ({ label: `${name} (порт ${port})`, protocol: 'tcp', port: Number(port) })),
  ...(config.dns.allowRemoteRequests ? [{ label: 'DNS (порт 53)', protocol: 'udp', port: 53 } as const] : []),
]

const knock = (door: Pick<Door, 'protocol' | 'port'>, src: string, dst: string, inIfaceId: string): Packet => ({
  src, dst, protocol: door.protocol, srcPort: 40512, dstPort: door.port, inIfaceId, outIfaceId: '', state: 'new', natState: [],
})

const failed = (from: MapNodeId, start: string, { node, note, summary, fix }: Trouble): ProbeResult => ({ id, ok: false, hops: [step(from, start), { node, note, ok: false }], stoppedAt: node, summary, fix })

const naming = (doors: Door[]) => `${doors.slice(0, 3).map((door) => door.label).join(', ')}${doors.length > 3 ? ` и ещё ${doors.length - 3}` : ''}`

/** Чужой стучится во все двери по очереди. Возвращает беду или правило, которое его остановило. */
function outside(world: World): { trouble: Trouble } | { trouble: null; wall: FilterRule | null } {
  const { config } = world
  const open: { door: Door; packet: Packet; rule: FilterRule | null }[] = []
  let wall: FilterRule | null = null
  for (const door of doorsOf(world)) {
    const { packet } = applyDstNat(world, knock(door, PLAN.outsideAddress, PLAN.wanAddress, WAN), PLAN.wanAddress)
    // Этот порт проброшен внутрь: до самого роутера пакет не доходит.
    if (packet.dst !== PLAN.wanAddress) continue
    const verdict = runFilter(world, 'input', packet)
    if (verdict.accepted) open.push({ door, packet, rule: verdict.rule })
    else wall ??= verdict.rule
  }
  const [first] = open
  if (!first) return { trouble: null, wall }

  const forStrangers = (item: AnyRule) =>
    item.chain === 'input' && (item.action === 'drop' || item.action === 'reject') && (item.inIfaceId !== '' || item.srcAddress !== '') && (!('connectionState' in item) || item.connectionState.length === 0 || item.connectionState.includes('new'))
  const fix =
    whyNotFired(world, { list: 'Filter Rules', chain: 'input', packet: first.packet, winner: first.rule, meant: forStrangers }) ??
    `${FILTER} > «+»: Chain input, In. Interface ${ifaceName(config, WAN)}, Action drop.${first.rule ? ` Поставь выше #${config.filter.indexOf(first.rule)}.` : ''}`
  const doors = naming(open.map(({ door }) => door))
  return { trouble: { node: 'router', note: `Чужому открыто: ${doors}.`, summary: `Из интернета до роутера можно достучаться: ${doors}. Пароль к нему сможет подбирать кто угодно.`, fix } }
}

/** Свой ноутбук входит в WinBox: закрыться от чужих и запереть себя - разные вещи. */
function inside(world: World): Trouble | null {
  const { config, runtime } = world
  const { address, serviceIfaceId } = runtime.hosts.laptop
  const noAddress = addressTrouble(world, 'laptop')
  if (noAddress) return noAddress
  const from = address ?? ''
  const locked = (note: string, summary: string, fix: string): Trouble => ({ node: 'router', note, summary, fix })
  const admits = (allowed: string[]) => allowed.length === 0 || allowed.some((net) => inCidr(from, net))

  const winbox = config.services.find((service) => service.id === WINBOX)
  if (!winbox || winbox.disabled) return locked('Служба winbox выключена.', 'Дверь заперта и для своих: служба winbox выключена, по адресу в роутер не войти.', 'IP > Services: выдели winbox и нажми синюю галочку.')
  if (!admits(winbox.availableFrom)) return locked(`С адреса ${from} в WinBox не пускают.`, `Дверь заперта и для своих: winbox принимает только ${winbox.availableFrom.join(', ')}, а у ноутбука адрес ${from}.`, `IP > Services, winbox: впиши в Available From ${PLAN.lanNetwork}.`)

  const packet = knock({ protocol: 'tcp', port: Number(winbox.port) }, from, routerIpOn(world, serviceIfaceId) ?? PLAN.lanGateway, serviceIfaceId ?? '')
  const gate = runFilter(world, 'input', packet)
  if (!gate.accepted && gate.rule) {
    const name = ruleName(config.filter, gate.rule)
    return locked(`Firewall не пустил ноутбук: ${name}.`, `Дверь заперта и для своих: ноутбук стучится в WinBox, а его останавливает ${name}.`, `${FILTER}, правило #${config.filter.indexOf(gate.rule)}: поставь In. Interface ${ifaceName(config, WAN)}, чтобы оно ловило только чужих.`)
  }

  const own = config.users.filter((user) => user.name !== 'admin' && user.group === 'full' && !user.disabled)
  if (own.length === 0) return locked('Входят под именем admin.', 'Своего пользователя с полными правами нет. Остаётся admin, а это имя знают все и подбирают первым.', `System > Users > «+»: Name ${PLAN.adminName}, Group full и длинный пароль.`)
  if (!own.some((user) => admits(user.allowedAddress))) return locked(`С адреса ${from} пользователю нельзя.`, `Пользователю ${own[0]?.name} вход с адреса ${from} закрыт: так велит Allowed Address.`, `System > Users, ${own[0]?.name}: очисти Allowed Address или впиши ${PLAN.lanNetwork}.`)
  return null
}

export const routerClosed: ExtraProbe = {
  applies: (config) => config.users.some((user) => user.name !== 'admin'),
  run: (world) => {
    const strange = `Чужой с адреса ${PLAN.outsideAddress} стучится на ${PLAN.wanAddress} во все двери подряд.`
    const noAddress = wanTrouble(world)
    if (noAddress) return failed('internet', strange, noAddress)
    const result = outside(world)
    if (result.trouble) return failed('internet', strange, result.trouble)
    const trouble = inside(world)
    if (trouble) return failed('laptop', 'Свой ноутбук открывает WinBox.', trouble)
    const wall = result.wall ? ruleName(world.config.filter, result.wall) : 'Firewall'
    return {
      id,
      ok: true,
      hops: [step('internet', strange), step('router', `Не открылась ни одна: пакеты остановило ${wall}.`)],
      stoppedAt: 'router',
      summary: `Чужому не открылась ни одна дверь: сработало ${wall}. А свой ноутбук в WinBox входит.`,
      fix: null,
    }
  },
}
