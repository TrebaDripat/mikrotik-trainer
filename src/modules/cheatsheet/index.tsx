import { Segmented } from '@/shared/ui'
import { patchCheatsheet, useCheatsheet, type Section } from './store'
import { ChecklistsSection } from './ui/ChecklistsSection'
import { FlagsSection } from './ui/FlagsSection'
import { GlossarySection } from './ui/GlossarySection'
import { MovesSection } from './ui/MovesSection'
import { TablesSection } from './ui/TablesSection'
import { TroublesSection } from './ui/TroublesSection'

const SECTIONS: { value: Section; label: string }[] = [
  { value: 'troubles', label: 'Диагностика глазами' },
  { value: 'checklists', label: 'Чек-листы' },
  { value: 'glossary', label: 'Словарь' },
  { value: 'tables', label: 'Порты, адреса, кабель' },
  { value: 'moves', label: 'Куда переехали кнопки' },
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
      {section === 'glossary' && <GlossarySection />}
      {section === 'tables' && <TablesSection />}
      {section === 'checklists' && <ChecklistsSection />}
    </div>
  )
}
