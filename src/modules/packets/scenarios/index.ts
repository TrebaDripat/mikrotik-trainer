import { arp } from './arp'
import { dhcp } from './dhcp'
import { dns } from './dns'
import { firewall } from './firewall'
import { masquerade } from './masquerade'
import { ping } from './ping'
import { portForward } from './port-forward'
import { tcp } from './tcp'
import type { DhcpReply, Scenario, ScenarioId, Step } from './types'
import { vpn } from './vpn'

/** Порядок - как в уроках: сначала своя сеть, потом имена и разговор, потом интернет и защита. */
export const SCENARIOS: Scenario[] = [dhcp, arp, ping, dns, tcp, masquerade, portForward, firewall, vpn]

export const scenarioById = (id: ScenarioId): Scenario => SCENARIOS.find((scenario) => scenario.id === id) ?? dhcp

/** Шаги с учётом развилки, если она у сценария есть. */
export const stepsOf = (scenario: Scenario, reply: DhcpReply): Step[] => scenario.fork?.options.find((option) => option.value === reply)?.steps ?? scenario.steps
