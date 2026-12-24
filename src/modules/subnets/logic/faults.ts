import { inCidr } from '@/shared/net/ip'
import { PLAN } from '@/shared/net/plan'

/** Лаборатория ошибок: цепочка узлов, по которой идёт пакет, и настройки, которые можно сломать. */
export type NodeId = 'pc' | 'port' | 'router' | 'firewall' | 'isp' | 'target'
export const CHAIN: NodeId[] = ['pc', 'port', 'router', 'firewall', 'isp', 'target']

export type CheckId = 'ping' | 'site'
export const CHECKS: CheckId[] = ['ping', 'site']

export interface LabSettings {
  /** Настройки IPv4 на компьютере. */
  gateway: string
  dns: string | null
  /** Порт свитча, в который воткнут компьютер. */
  port: 'untagged' | 'tagged'
  /** Что Firewall делает с пакетами из локальной сети в интернет. */
  forward: 'accept' | 'drop'
}

export const HEALTHY: LabSettings = { gateway: PLAN.lanGateway, dns: PLAN.lanGateway, port: 'untagged', forward: 'accept' }

export type FaultId = 'none' | 'gateway' | 'dns' | 'vlan' | 'firewall'
export const FAULT_IDS: FaultId[] = ['none', 'gateway', 'dns', 'vlan', 'firewall']

/** Соседний адрес, за которым никого нет: опечатка на одну цифру. */
export const WRONG_GATEWAY = '192.168.88.2'

const BROKEN: Record<FaultId, Partial<LabSettings>> = {
  none: {},
  gateway: { gateway: WRONG_GATEWAY },
  dns: { dns: null },
  vlan: { port: 'tagged' },
  firewall: { forward: 'drop' },
}

export const settingsOf = (fault: FaultId): LabSettings => ({ ...HEALTHY, ...BROKEN[fault] })

export type StopReason = 'no-dns' | 'no-gateway' | 'wrong-vlan' | 'dropped'

export interface LabStep {
  node: NodeId
  /** Что внутри: просьба выдать адрес, вопрос к DNS, ответ DNS, сам запрос, ответ на него. */
  cargo: 'dhcp' | 'question' | 'address' | 'request' | 'reply'
  /** На участке между портом и роутером пакет идёт с наклейкой VLAN. */
  tagged: boolean
  stop: StopReason | null
}

export interface LabRun {
  check: CheckId
  steps: LabStep[]
  stoppedAt: NodeId | null
  reason: StopReason | null
}

/** Проводит пакет по цепочке узел за узлом и останавливает там, где настройка его не пускает. */
export function runCheck(check: CheckId, settings: LabSettings): LabRun {
  const steps: LabStep[] = []
  const go = (node: NodeId, cargo: LabStep['cargo'], tagged = false) => {
    steps.push({ node, cargo, tagged, stop: null })
  }
  const stopAt = (node: NodeId, cargo: LabStep['cargo'], reason: StopReason): LabRun => {
    steps.push({ node, cargo, tagged: false, stop: reason })
    return { check, steps, stoppedAt: node, reason }
  }

  // Порт клеит метку по PVID, а он остался 1: в чужой VLAN уезжает уже самая первая посылка, просьба выдать адрес.
  // Без адреса и шлюза ни ping, ни вопрос к DNS из компьютера вообще не выходят.
  if (settings.port === 'tagged') {
    go('pc', 'dhcp')
    return stopAt('port', 'dhcp', 'wrong-vlan')
  }
  go('pc', check === 'site' ? 'question' : 'request')

  if (check === 'site') {
    // До DNS в своей сети шлюз не нужен, поэтому с неверным шлюзом имя всё равно находится.
    if (!settings.dns || !inCidr(settings.dns, PLAN.lanAddress)) return stopAt('pc', 'question', 'no-dns')
    go('port', 'question', true)
    go('router', 'question')
    go('pc', 'address')
  }

  if (settings.gateway !== PLAN.lanGateway) return stopAt('pc', 'request', 'no-gateway')
  go('port', 'request', true)
  go('router', 'request')
  if (settings.forward === 'drop') return stopAt('firewall', 'request', 'dropped')
  go('firewall', 'request')
  go('isp', 'request')
  go('target', 'request')
  go('pc', 'reply')
  return { check, steps, stoppedAt: null, reason: null }
}

/** Самый дальний узел, до которого пакет добрался к этому шагу. */
export function reachedNode(run: LabRun, index: number): number {
  return Math.max(...run.steps.slice(0, index + 1).map((step) => CHAIN.indexOf(step.node)))
}
