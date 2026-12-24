import type { Trouble } from '../types'
import { noAddress } from './no-address'
import { noInternet } from './no-internet'
import { portForward } from './port-forward'
import { wifiVlan } from './wifi-vlan'

export const TROUBLES: Trouble[] = [noInternet, portForward, wifiVlan, noAddress]
