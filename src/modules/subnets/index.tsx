import { Segmented, WhyPanel, type Why } from '@/shared/ui'
import { useApp } from '@/store'
import { DrillSection } from './drill/DrillSection'
import { FaultsSection } from './faults/FaultsSection'
import { RoomsSection } from './rooms/RoomsSection'
import type { StandSection } from './slice'
import { VlanSection } from './vlan/VlanSection'

const SECTIONS = [
  { value: 'subnets', label: 'Подсети' },
  { value: 'drill', label: 'Задачи на подсети' },
  { value: 'vlan', label: 'VLAN' },
  { value: 'errors', label: 'Лаборатория ошибок' },
] as const

const VIEWS = { subnets: RoomsSection, drill: DrillSection, vlan: VlanSection, errors: FaultsSection }

const WHY: Record<StandSection, Why> = {
  subnets: {
    what: 'Маска делит адреса на «комнаты». Кто в одной комнате, говорит напрямую. Кто в разных, идёт через роутер.',
    why: 'Чтобы не держать сотни устройств в одной куче: гости, камеры и бухгалтерия расходятся по своим комнатам. Сама маска — только счёт адресов. Провода делит VLAN, а кто к кому ходит, решает Firewall.',
    without: 'Все устройства лежат одной кучей: не поймёшь по адресу, камера это или гость, и правило для целой группы не напишешь.',
    lesson: 'mask',
  },
  drill: {
    what: 'Задачи: найти сеть по адресу, понять, соседи ли двое, подобрать маску под число устройств.',
    why: 'Это считают, когда заводят новую сеть, читают чужие настройки или ищут, почему двое друг друга не видят.',
    without: 'Придётся каждый раз открывать калькулятор и верить ему на слово, а ошибка в одной цифре маски ломает связь у половины офиса.',
    lesson: 'mask',
  },
  vlan: {
    what: 'VLAN — несколько отдельных сетей на одних и тех же проводах. У каждой свой номер и свой цвет.',
    why: 'Гости и офис сидят в одних стенах и на одном свитче, но не должны видеть друг друга. Второй комплект проводов стоил бы дорого.',
    without: 'Либо все в одной сети, либо к каждой комнате тянут второй кабель и ставят второй свитч.',
    lesson: 'tags',
  },
  errors: {
    what: 'Одна и та же сеть, в которой сломана одна настройка. Пакет летит и останавливается там, где его остановила ошибка.',
    why: 'На работе видно только следствие: «не открывается». Здесь видно причину, и связь между ними запоминается глазами.',
    without: 'Без этой привычки чинят наугад: перезагружают роутер, меняют кабели и не знают, что помогло.',
    lesson: 'usual-faults',
  },
}

export default function SubnetsModule() {
  const { section, intro } = useApp((state) => state.subnets)
  const setSubnets = useApp((state) => state.setSubnets)
  const View = VIEWS[section]
  return (
    <div className="mx-auto max-w-[1408px] space-y-4 px-4 py-4 sm:px-6">
      <h1 className="sr-only">Стенд подсетей и VLAN</h1>
      <Segmented label="Раздел стенда" options={[...SECTIONS]} value={section} onChange={(next) => setSubnets({ section: next })} />
      <WhyPanel text={WHY[section]} open={intro} onToggle={() => setSubnets({ intro: !intro })} />
      <View />
    </div>
  )
}
