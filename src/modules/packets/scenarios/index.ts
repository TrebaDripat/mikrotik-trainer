import { arp } from './arp'
import { dhcp } from './dhcp'
import { dns } from './dns'
import { masquerade } from './masquerade'
import { portForward } from './port-forward'
import type { DhcpReply, Scenario, ScenarioId, Step } from './types'

export const SCENARIOS: Scenario[] = [dhcp, arp, dns, masquerade, portForward]

export const scenarioById = (id: ScenarioId): Scenario => SCENARIOS.find((scenario) => scenario.id === id) ?? dhcp

/** Шаги с учётом развилки, если она у сценария есть. */
export const stepsOf = (scenario: Scenario, reply: DhcpReply): Step[] => scenario.fork?.options.find((option) => option.value === reply)?.steps ?? scenario.steps
