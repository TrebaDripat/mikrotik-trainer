import { useEffect } from 'react'
import { cx } from '@/shared/cx'
import type { NotesSection } from '@/shared/devops/works'
import { Segmented } from '@/shared/ui'
import { useApp } from '@/store'
import { useNotes } from './store'
import { ChecklistsSection } from './ui/ChecklistsSection'
import { CommandsSection } from './ui/CommandsSection'
import { GlossarySection } from './ui/GlossarySection'
import { PairsSection } from './ui/PairsSection'
import { SymptomsSection } from './ui/SymptomsSection'
import { TablesSection } from './ui/TablesSection'

const SECTIONS: { value: NotesSection; label: string }[] = [
  { value: 'commands', label: 'Команды' },
  { value: 'symptoms', label: 'Что значит эта ошибка' },
  { value: 'pairs', label: 'Похожее и разное' },
  { value: 'tables', label: 'Таблицы и считалки' },
  { value: 'checklists', label: 'Чек-листы' },
  { value: 'glossary', label: 'Словарь' },
]
/** Разделы на весь экран: список и карточка прокручиваются сами, поиск всегда на виду. */
const TALL: NotesSection[] = ['commands', 'symptoms', 'pairs']

const focusSearch = () => document.getElementById('notes-search')?.focus({ preventScroll: true })

/** «Шпаргалка DevOps»: её открывают посреди работы рядом с настоящим сервером. Поэтому без вступлений и сразу с поиском. */
export default function NotesModule() {
  const section = useApp((s) => s.notes)
  const copied = useNotes((s) => s.copied)

  useEffect(() => {
    // На телефоне сразу выскочила бы клавиатура и закрыла полэкрана.
    if (window.matchMedia('(min-width: 820px) and (pointer: fine)').matches) focusSearch()
    // Клавиша «/» ведёт к поиску с любого места, в любой раскладке.
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Slash' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest('input:not([type=radio],[type=checkbox]), textarea')) return
      if (!document.getElementById('notes-search')) return
      event.preventDefault()
      focusSearch()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className={cx('mx-auto flex max-w-[1360px] flex-col gap-3 px-4 pt-4 pb-14 sm:px-6 lg:px-8', TALL.includes(section) && 'min-[820px]:h-[calc(100dvh-var(--app-header))] min-[820px]:min-h-[560px] min-[820px]:pb-4')}>
      <h1 className="sr-only">Шпаргалка DevOps</h1>
      <Segmented label="Раздел шпаргалки" options={SECTIONS} value={section} onChange={useApp.getState().setNotes} className="self-start" />
      <p role="status" className="sr-only">
        {copied && (copied.ok ? `Скопировано: ${copied.text}` : 'Скопировать не вышло: браузер не дал доступ к буферу')}
      </p>
      {section === 'commands' && <CommandsSection />}
      {section === 'symptoms' && <SymptomsSection />}
      {section === 'pairs' && <PairsSection />}
      {section === 'tables' && <TablesSection />}
      {section === 'checklists' && <ChecklistsSection />}
      {section === 'glossary' && <GlossarySection />}
    </div>
  )
}
