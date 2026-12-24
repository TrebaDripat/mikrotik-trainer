import { ClipboardPaste, Wrench, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { workInfo } from '@/shared/devops/works'
import { Button, IconButton, Rich } from '@/shared/ui'
import { SYMPTOM_GROUPS, SYMPTOMS } from '../data/symptoms'
import type { Symptom } from '../data/types'
import { openWork } from '../go'
import { diagnose } from '../logic/diagnose'
import { patchNotes, useNotes } from '../store'
import { Care, LessonLink, linkLook, Part } from './bits'
import { CommandLine, LineButtons } from './CommandLine'
import { Finder } from './Finder'

function Detail({ item }: { item: Symptom }) {
  const { work } = item
  return (
    <article>
      <h2 className="text-[21px] leading-tight font-semibold">{item.gist}</h2>
      <pre aria-label="Как это выглядит" className="mt-2.5 rounded-lg border border-line bg-sunken px-3.5 py-2 font-mono text-[13px] leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap text-ink">
        {item.screen.join('\n')}
      </pre>
      <Part title="Что это значит">
        <Rich text={item.means} />
      </Part>
      <Part title="Отчего бывает, самое частое сверху">
        <ol className="list-decimal space-y-1 pl-5 marker:text-ink-3">
          {item.causes.map((cause) => (
            <li key={cause}>
              <Rich text={cause} />
            </li>
          ))}
        </ol>
      </Part>
      <Part title="Первым делом">
        <p className="mb-2">
          <Rich text={item.first.text} />
        </p>
        <CommandLine run={item.first.run} copy={false} />
        <LineButtons run={item.first.run} open={item.first.open} />
      </Part>
      {item.care && <Care text={item.care} />}
      <div className="mt-3 flex flex-wrap gap-x-6">
        <LessonLink id={item.lesson} />
        {work && (
          <button type="button" onClick={() => openWork(work)} className={linkLook}>
            <Wrench aria-hidden className="size-4 shrink-0" />
            {workInfo(work).kind === 'fix' ? 'Починить самому' : 'Сделать руками'}: «{workInfo(work).title}»
          </button>
        )}
      </div>
    </article>
  )
}

/** «Что значит эта ошибка»: вставил кусок журнала - получил ответ, что это и с чего начать. */
export function SymptomsSection() {
  const error = useNotes((s) => s.error)
  const symptomId = useNotes((s) => s.symptomId)
  const searching = error.trim() !== ''
  const { items, swapped } = diagnose(SYMPTOMS, error)
  const change = (text: string) => patchNotes({ error: text, symptomId: null })
  const activeId = symptomId ?? items[0]?.id
  return (
    <Finder
      label="Ошибки"
      groups={searching ? [{ items }] : [...SYMPTOM_GROUPS]}
      openId={symptomId}
      onOpen={(id) => patchNotes({ symptomId: id })}
      eager={searching}
      row={(item) => (
        <>
          <span className="truncate font-mono text-[14px] font-semibold">{item.name}</span>
          <span className={cx('text-sm leading-snug', item.id === activeId ? 'text-steel' : 'text-ink-2')}>{item.gist}</span>
        </>
      )}
      detail={(item) => <Detail item={item} />}
      head={
        <div className="relative border-b border-line">
          <label className="block">
            <span className="sr-only">Вставь ошибку или опиши словами</span>
            <ClipboardPaste aria-hidden className="pointer-events-none absolute top-3.5 left-3.5 size-4.5 text-ink-2" />
            <textarea
              id="notes-search"
              value={error}
              onChange={(event) => change(event.target.value)}
              rows={3}
              spellCheck={false}
              placeholder="Вставь сюда ошибку, хоть всю строку журнала. Или напиши: порт занят, 137"
              className="block w-full resize-none rounded-t-xl bg-paper py-3 pr-11 pl-10.5 text-[15px] leading-snug placeholder:text-ink-3"
            />
          </label>
          <p role="status" className={cx('px-3.5 text-sm text-ink-2', searching && items.length > 0 && 'pb-2')}>
            {searching && items.length > 0 && (swapped ? `Показано по слову «${swapped}»: похоже, раскладка другая.` : `Похожих: ${items.length}. Самая точная сверху.`)}
          </p>
          {searching && (
            <IconButton look="ghost" size="sm" label="Очистить" onClick={() => change('')} className="absolute top-1.5 right-1.5 size-9!">
              <X aria-hidden className="size-4" />
            </IconButton>
          )}
        </div>
      }
      empty={
        <div className="px-3.5 py-5">
          <p className="text-[17px] font-semibold">Такой ошибки здесь нет</p>
          <p className="mt-1 text-[15px] text-ink-2">Оставь одну строку, ту, где есть `error`, `failed` или `denied`. Сервер пишет много, а виновата обычно первая такая строка.</p>
          <Button className="mt-3" onClick={() => change('')}>
            Показать все ошибки
          </Button>
        </div>
      }
    />
  )
}
