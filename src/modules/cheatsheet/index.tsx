import { Segmented } from '@/shared/ui'
import { patchCheatsheet, useCheatsheet, type Section } from './store'
import { FlagsSection } from './ui/FlagsSection'
import { MovesSection } from './ui/MovesSection'
import { TroublesSection } from './ui/TroublesSection'

const SECTIONS: { value: Section; label: string }[] = [
  { value: 'moves', label: 'Куда переехали кнопки' },
  { value: 'troubles', label: 'Диагностика глазами' },
  { value: 'flags', label: 'Флаги и практика' },
]

/** «Шпаргалка админа»: её открывают посреди беды, рядом с настоящим роутером. Поэтому без вступлений. */
export default function CheatsheetModule() {
  const section = useCheatsheet((s) => s.section)
  return (
    <div className="mx-auto max-w-[1360px] space-y-5 px-4 pt-5 pb-14 sm:px-6 lg:px-8">
      <h1 className="sr-only">Шпаргалка админа</h1>
      <Segmented label="Раздел шпаргалки" options={SECTIONS} value={section} onChange={(value) => patchCheatsheet({ section: value })} />
      {section === 'moves' && <MovesSection />}
      {section === 'troubles' && <TroublesSection />}
      {section === 'flags' && <FlagsSection />}
    </div>
  )
}
