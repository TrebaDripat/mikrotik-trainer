import { useDeferredValue, useState } from 'react'
import { Search } from 'lucide-react'
import { DEV_TERMS } from '@/shared/devops/glossary'
import type { Term } from '@/shared/glossary'
import { search } from '../logic/search'
import { LessonLink } from './bits'

const SORTED: Term[] = [...DEV_TERMS].sort((a, b) => a.word.localeCompare(b.word, 'ru', { numeric: true }))
const fieldsOf = ({ word, full = '', text }: Term) => [word, full, text]

/** Словарь: слово, что это такое и урок, где подробно. */
export function GlossarySection() {
  const [query, setQuery] = useState('')
  const { items, swapped } = search(SORTED, fieldsOf, useDeferredValue(query))
  const searching = query.trim() !== ''
  return (
    <section aria-label="Словарь" className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <label className="relative block w-full max-w-96">
          <span className="sr-only">Найти слово</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-2" />
          <input
            id="notes-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Откат, под, rollback, CI"
            className="h-11 w-full rounded-lg border border-line bg-paper pr-3 pl-10.5 text-[16px] placeholder:text-ink-3 hover:border-ink-3"
          />
        </label>
        <p role="status" className="text-[15px] text-ink-2 tabular-nums">
          {!searching ? `Слов в словаре: ${SORTED.length}` : swapped ? `Показано по слову «${swapped}»: похоже, раскладка другая.` : `Нашлось: ${items.length}`}
        </p>
      </div>
      {items.length === 0 && <p className="text-[17px]">Такого слова нет. Попробуй короче или по-английски. Слова про адреса, порты и DNS — в шпаргалке сетей.</p>}
      <dl className="gap-x-10 min-[820px]:columns-2">
        {items.map((term) => (
          <div key={term.id} className="break-inside-avoid border-t border-line py-3">
            <dt className="text-[17px] font-semibold">
              {term.word}
              {term.full && <span className="ml-2 text-[15px] font-normal text-ink-2">{term.full}</span>}
            </dt>
            <dd className="mt-0.5 text-[16px] leading-relaxed">
              {term.text}
              {term.lesson && (
                <span className="block">
                  <LessonLink id={term.lesson} />
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
