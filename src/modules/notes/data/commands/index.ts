import type { CommandCard, CommandGroup } from '../types'
import { CLUSTER } from './cluster'
import { CONTAINERS } from './containers'
import { GIT } from './git'
import { INFRA } from './infra'
import { SERVER } from './server'
import { SERVICES } from './services'

/** Команды по делам: от сервера к облаку, как идут ступени «Пути DevOps». */
export const COMMAND_GROUPS: readonly CommandGroup[] = [...SERVER, ...SERVICES, ...GIT, ...CONTAINERS, ...CLUSTER, ...INFRA]
export const COMMAND_CARDS: readonly CommandCard[] = COMMAND_GROUPS.flatMap((group) => group.cards)
