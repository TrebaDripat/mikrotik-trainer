import { useMemo } from 'react'
import { explainLine } from '../explain'
import type { Manual } from '../types'

/** «Разбор команды»: каждое слово строки и что оно значит. Меняется, пока набираешь. */
export function ExplainLine({ line, typing, manuals }: { line: string; typing: boolean; manuals: Record<string, Manual> }) {
  const parts = useMemo(() => explainLine(line, manuals), [line, manuals])
  return (
    <section aria-label="Разбор команды" className="max-h-28 min-h-14 shrink-0 overflow-y-auto border-t border-white/12 bg-[#1e2d37] px-4 py-2 text-[15px] leading-snug [scrollbar-width:thin]">
      {parts.length === 0 ? (
        <p className="pt-1.5 text-steel">Здесь появится разбор команды: что значит каждое слово.</p>
      ) : (
        <>
          <p className="sr-only">{typing ? 'Ты набираешь' : 'Последняя команда'}</p>
          <dl className="flex flex-wrap gap-x-4 gap-y-1">
            {parts.map((part, index) => (
              <div key={index} className="flex max-w-full items-baseline gap-1.5">
                <dt className="max-w-full shrink-0 font-mono text-[14px] [overflow-wrap:anywhere] text-white">{part.text}</dt>
                <dd className="text-steel">{part.means}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  )
}
