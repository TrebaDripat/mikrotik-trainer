import type { RosVersion, RouterConfig } from '@/core/router/types'
import { WAN } from '@/core/sim/path'
import { runFilter, type Packet } from '@/core/sim/rules'
import { worldOf } from '@/core/sim/world'
import { PLAN } from '@/shared/net/plan'

/** Починено, но дверь осталась открытой: этого не прощают ни в одной заявке. null - всё закрыто. */
export function leftOpen(config: RouterConfig, version: RosVersion): string | null {
  const world = worldOf(config, version)
  const { laptop, phone, guest } = world.runtime.hosts
  const stranger = (protocol: 'tcp' | 'udp', dst: string, dstPort: number, outIfaceId = ''): Packet => ({ src: PLAN.outsideAddress, dst, protocol, srcPort: 51000, dstPort, inIfaceId: WAN, outIfaceId, state: 'new', natState: [] })
  const toRouter = (protocol: 'tcp' | 'udp', port: number) => runFilter(world, 'input', stranger(protocol, PLAN.wanAddress, port)).accepted
  if (toRouter('tcp', 8291)) return 'Любой из интернета теперь может стучаться в WinBox роутера и подбирать пароль. В `IP > Firewall > Filter Rules` не хватает запрета: `input`, `In. Interface` — порт провайдера, `drop`.'
  if (config.dns.allowRemoteRequests && toRouter('udp', 53)) return 'Роутер отвечает на вопросы DNS всему интернету, такие роутеры используют для атак. Закрой `input` со стороны провайдера.'
  if (laptop.address && runFilter(world, 'forward', stranger('tcp', laptop.address, 445, laptop.serviceIfaceId ?? '')).accepted) return 'В `forward` больше нет запрета для чужих: пакет, пришедший со стороны провайдера, роутер передаст в офис. Верни правило `drop` с `In. Interface` — порт провайдера.'
  if (phone.openWifi || guest.openWifi) return 'Wi-Fi остался без пароля: подключится любой, кто рядом.'
  return null
}
