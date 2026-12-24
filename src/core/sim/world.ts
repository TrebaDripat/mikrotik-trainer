import { ifaceById, isIfaceVisible } from '@/core/router/edit'
import { runtimeOf, type RouterRuntime, type RuntimeAddress } from '@/core/router/runtime'
import type { RosVersion, RouterConfig } from '@/core/router/types'
import { inCidr, parseCidr } from '@/shared/net/ip'

/** Роутер целиком: настройки и то, что из них получилось. */
export interface World {
  config: RouterConfig
  runtime: RouterRuntime
  version: RosVersion
}

export const worldOf = (config: RouterConfig, version: RosVersion): World => ({ config, version, runtime: runtimeOf(config, version) })

/** Порт внутри моста. Firewall его не видит: для него такой пакет входит через сам мост. */
export const isBridged = ({ runtime }: World, ifaceId: string): boolean => runtime.bridgePorts.some((port) => port.ifaceId === ifaceId && !port.disabled)

/** Адреса роутера, которые сейчас работают: запись включена и интерфейс жив. */
export function liveAddresses({ config, runtime, version }: World): RuntimeAddress[] {
  return runtime.addresses.filter((item) => {
    const iface = ifaceById(config, item.ifaceId)
    return !item.disabled && iface !== undefined && !iface.disabled && isIfaceVisible(iface, version)
  })
}

/** 192.168.88.1/24 -> 192.168.88.1 */
export const ipOf = (cidr: string): string => cidr.split('/')[0] ?? ''

/** Адрес самого роутера на интерфейсе: его и надо писать устройствам в Gateway. */
export function routerIpOn(world: World, ifaceId: string | null): string | null {
  const own = liveAddresses(world).find((item) => item.ifaceId === ifaceId)
  return own ? ipOf(own.address) : null
}

export interface Route {
  dstAddress: string
  ifaceId: string
  /** Пусто - адресат живёт прямо за этим интерфейсом. */
  gateway: string
}

/** Выбор маршрута как в RouterOS: самая узкая подходящая сеть, при равенстве - меньшая Distance. */
export function findRoute(world: World, dst: string): Route | null {
  const prefix = (cidr: string) => parseCidr(cidr)?.prefix ?? 0
  const [best] = world.runtime.routes.filter((route) => route.active && inCidr(dst, route.dstAddress)).sort((a, b) => prefix(b.dstAddress) - prefix(a.dstAddress) || a.distance - b.distance)
  if (!best) return null
  const live = liveAddresses(world)
  const connected = live.find((item) => best.id === `dynamic-route:${item.id}`)
  if (connected) return { dstAddress: best.dstAddress, ifaceId: connected.ifaceId, gateway: '' }
  const via = live.find((item) => inCidr(best.gateway, item.address))
  return via ? { dstAddress: best.dstAddress, ifaceId: via.ifaceId, gateway: best.gateway } : null
}
