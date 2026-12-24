import { Segmented } from '@/shared/ui'
import { useApp } from '@/store'
import { FaultsSection } from './faults/FaultsSection'
import { RoomsSection } from './rooms/RoomsSection'
import { VlanSection } from './vlan/VlanSection'

const SECTIONS = [
  { value: 'subnets', label: 'Подсети' },
  { value: 'vlan', label: 'VLAN' },
  { value: 'errors', label: 'Лаборатория ошибок' },
] as const

const VIEWS = { subnets: RoomsSection, vlan: VlanSection, errors: FaultsSection }

export default function SubnetsModule() {
  const section = useApp((state) => state.subnets.section)
  const setSubnets = useApp((state) => state.setSubnets)
  const View = VIEWS[section]
  return (
    <div className="mx-auto max-w-[1408px] space-y-4 px-4 py-4 sm:px-6">
      <h1 className="sr-only">Стенд подсетей и VLAN</h1>
      <Segmented label="Раздел стенда" options={[...SECTIONS]} value={section} onChange={(next) => setSubnets({ section: next })} />
      <View />
    </div>
  )
}
