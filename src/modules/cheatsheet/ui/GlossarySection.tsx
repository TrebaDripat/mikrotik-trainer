import { useDeferredValue, useState } from 'react'
import { ArrowRight, Search } from 'lucide-react'
import { TERMS } from '@/shared/glossary'
import { lessonHref, lessonInfo } from '@/shared/lessons'

const SORTED = [...TERMS].sort((a, b) => a.word.localeCompare(b.word, 'ru', { numeric: true }))
const plain = (text: string) => text.toLowerCase().replaceAll('ё', 'е')

/** Словарь: слово, что это такое и урок, где подробно. */
export function GlossarySection() {
  const [query, setQuery] = useState('')
  const needle = plain(useDeferredValue(query).trim())
  // Сначала совпало само слово, потом его второе имя, потом объяснение.
  const rank = ({ word, full = '', text }: (typeof SORTED)[number]) => [word, full, text].findIndex((part) => plain(part).includes(needle))
  const found = needle ? SORTED.filter((term) => rank(term) >= 0).sort((a, b) => rank(a) - rank(b)) : SORTED
  return (
    <section aria-label="Словарь" className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <label className="relative block w-full max-w-80">
          <span className="sr-only">Найти слово</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-2" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Шлюз, masquerade, 169.254"
            className="h-11 w-full rounded-lg border border-line bg-paper pr-3 pl-10 text-[16px] placeholder:text-ink-3 hover:border-ink-3"
          />
        </label>
        <p role="status" className="text-[15px] text-ink-2 tabular-nums">
          {needle ? `Нашлось: ${found.length}` : `Слов в словаре: ${SORTED.length}`}
        </p>
      </div>
      {found.length === 0 && <p className="text-[17px]">Такого слова нет. Попробуй короче или по-английски, как в WinBox.</p>}
      <dl className="gap-x-10 min-[820px]:columns-2">
        {found.map((term) => (
          <div key={term.id} className="break-inside-avoid border-t border-line py-3">
            <dt className="text-[17px] font-semibold">
              {term.word}
              {term.full && <span className="ml-2 text-[15px] font-normal text-ink-2">{term.full}</span>}
            </dt>
            <dd className="mt-0.5 text-[16px] leading-relaxed">
              {term.text}
              {term.lesson && (
                <a href={lessonHref(term.lesson)} className="mt-1 flex w-max max-w-full items-center gap-1 text-[15px] text-ink-2 underline underline-offset-4 hover:text-ink">
                  Урок «{lessonInfo(term.lesson).title}»
                  <ArrowRight aria-hidden className="size-3.5 shrink-0" />
                </a>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
