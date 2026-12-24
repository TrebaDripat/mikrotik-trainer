import { PLAN } from '@/shared/net/plan'
import { defineDialog } from '../../engine/define'
import type { ClosedField } from '../../engine/types'
import { grey } from '../grey'
import { discoveryOptions } from '../iface-lists'

interface DiscoveryDraft {
  discovery: string
}

const MED_VLAN: ClosedField = { kind: 'closed', key: 'medVlan', label: 'LLDP MED Network Policy VLAN', hint: 'Номер VLAN, который роутер подскажет IP-телефону. Без таких телефонов поле не нужно.' }

/** Настройка одна на роутер, открывают её кнопкой Discovery Settings в окне Neighbors. */
export const discoverySettingsDialog = defineDialog<DiscoveryDraft>({
  id: 'discovery-settings',
  title: () => 'Discovery Settings',
  about: 'Где роутер рассказывает о себе соседям: имя, MAC-адрес, модель и версию RouterOS.',
  winbox4: 'То же место: IP > Neighbors, кнопка Discovery Settings в полосе справа.',
  tabs: [
    {
      id: 'discovery',
      label: 'Discovery',
      fields: [
        { kind: 'select', key: 'discovery', label: 'Interface', options: discoveryOptions, hint: `Список интерфейсов, на которых роутер объявляет себя и слушает других. ${PLAN.lanList} — только своя сеть, none — нигде. Со значением none роутер пропадёт из списка Neighbors в WinBox, но по адресу войти можно. На живом роутере перед полем бывает квадратик «!»: с ним ${PLAN.lanList} значит «все, кроме своих», поэтому его снимают.` },
        grey('interval', 'Discover Interval', '00:00:30', 'Как часто повторять объявление.', ['v7']),
        grey('lldpMed', 'LLDP MED', 'yes', 'Дополнения к LLDP для IP-телефонов.', ['v7']),
        MED_VLAN,
        grey('lldpMac', 'LLDP MAC/PHY Configuration/Status', 'no', 'Сообщать соседу скорость порта.', ['v7']),
        grey('lldpFrame', 'LLDP Maximum Frame Size', 'no', 'Сообщать самый большой размер кадра.', ['v7']),
        grey('lldpVlan', 'LLDP VLAN Information', 'no', 'Сообщать, какие VLAN есть на порту.', ['v7']),
        { kind: 'closed', key: 'protocol', label: 'Protocol', hint: 'Каким языком представляться. MNDP — свой у MikroTik, его слушает WinBox. LLDP понимают свитчи почти всех марок, CDP придумала Cisco. Обычно включены все три.' },
        grey('mode', 'Mode', 'tx and rx', 'tx — говорить, rx — слушать. rx only оставляет роутер молчаливым, но соседей он видит.', ['v7']),
      ],
    },
  ],
  create: ({ config }) => ({ discovery: config.macAccess.discovery }),
  load: (_itemId, { config }) => ({ discovery: config.macAccess.discovery }),
  save: ({ discovery }, { config }) => ({ config: { ...config, macAccess: { ...config.macAccess, discovery } }, itemId: 'discovery-settings' }),
})
