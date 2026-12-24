import type { KeyboardEvent } from 'react'
import { Search, TriangleAlert } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Code, Rich, Segmented } from '@/shared/ui'
import { COMMAND_GROUPS } from '../data/commands'
import { PROGRAMS, type CommandCard } from '../data/types'
import { findCommands, programTitle } from '../logic/commands'
import { lineOf } from '../logic/line'
import { copyText, patchNotes, useNotes } from '../store'
import { Care, LessonLink, Part, Screen } from './bits'
import { CommandLine, CopyIcon, LineButtons } from './CommandLine'
import { Finder } from './Finder'

const FILTERS = [{ value: 'all' as const, label: 'Всё' }, ...PROGRAMS.map(({ id, title }) => ({ value: id, label: title }))]

function Detail({ card }: { card: CommandCard }) {
  return (
    <article>
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-[21px] leading-tight font-semibold">{card.task}</h2>
        <span className="text-[15px] text-ink-2">{programTitle(card.program)}</span>
      </div>
      <CommandLine run={card.run} copy={false} />
      <LineButtons run={card.run} open={card.open} />
      {card.care && <Care text={card.care} />}
      <Part title="На что смотреть">
        {card.screen && <Screen lines={card.screen} />}
        <Rich text={card.look} />
      </Part>
      {card.more && (
        <Part title="Рядом">
          <ul className="space-y-2.5">
            {card.more.map(({ text, run }) => (
              <li key={run}>
                <p className="mb-1">{text}</p>
                <CommandLine run={run} />
              </li>
            ))}
          </ul>
        </Part>
      )}
      <Part title="Что здесь что">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-1.5">
          {card.parts.map(([word, text]) => (
            <div key={word} className="col-span-2 grid grid-cols-subgrid items-baseline max-[480px]:block">
              <dt className="max-w-56">
                <Code>{word}</Code>
              </dt>
              <dd>
                <Rich text={text} />
              </dd>
            </div>
          ))}
        </dl>
      </Part>
      <div className="mt-3">
        <LessonLink id={card.lesson} />
      </div>
    </article>
  )
}

function Row({ card, active }: { card: CommandCard; active: boolean }) {
  const line = lineOf(card.run, useNotes((s) => s.own))
  return (
    <>
      <span className="flex items-center gap-1.5 text-[15px] leading-snug font-semibold">
        {card.task}
        {card.care && <TriangleAlert aria-label="есть чего остерегаться" className={cx('size-3.5 shrink-0', active ? 'text-[#ff9d94]' : 'text-bad')} />}
      </span>
      <span className={cx('truncate font-mono text-[13px]', active ? 'text-steel' : 'text-ink-2')}>{line}</span>
    </>
  )
}

/** «Команды»: дело словами, строка для терминала и что в ней что. */
export function CommandsSection() {
  const query = useNotes((s) => s.query)
  const program = useNotes((s) => s.program)
  const commandId = useNotes((s) => s.commandId)
  const { items, swapped } = findCommands(query, program)
  const searching = query.trim() !== ''
  const groups = searching ? [{ items }] : COMMAND_GROUPS.map(({ title, cards }) => ({ title, items: cards.filter((card) => items.includes(card)) })).filter((group) => group.items.length > 0)
  const elsewhere = items.length === 0 && program !== 'all' ? findCommands(query, 'all').items.length : 0
  const search = (text: string) => patchNotes({ query: text, commandId: null })

  // Руки на клавиатуре: стрелки ведут по списку, Enter копирует открытое.
  const onKey = (event: KeyboardEvent) => {
    const at = Math.max(0, items.findIndex((card) => card.id === commandId))
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = items[Math.min(items.length - 1, Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)))]
      if (next) patchNotes({ commandId: next.id })
    } else if (event.key === 'Enter' && items[at]) {
      event.preventDefault()
      void copyText(lineOf(items[at].run, useNotes.getState().own))
    } else if (event.key === 'Escape') search('')
  }

  return (
    <>
      <Segmented
        label="Программа"
        options={FILTERS}
        value={program}
        onChange={(value) => patchNotes({ program: value, commandId: null })}
        className="relative max-w-full min-w-0 self-start max-[819px]:flex-nowrap! max-[819px]:overflow-x-auto max-[819px]:[scrollbar-width:none] max-[819px]:[&_label]:shrink-0"
      />
      <Finder
        label="Дела и команды"
        groups={groups}
        openId={commandId}
        onOpen={(id) => patchNotes({ commandId: id })}
        eager={searching}
        row={(card) => <Row card={card} active={card.id === (commandId ?? items[0]?.id)} />}
        side={(card) => <RowCopy card={card} />}
        detail={(card) => <Detail card={card} />}
        head={
          <div className="border-b border-line">
            <label className="relative block">
              <span className="sr-only">Что нужно сделать</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-ink-2" />
              <input
                id="notes-search"
                type="search"
                value={query}
                onChange={(event) => search(event.target.value)}
                onKeyDown={onKey}
                autoComplete="off"
                spellCheck={false}
                placeholder="Диск, порт занят, откат, docker logs"
                className="h-12 w-full rounded-t-xl bg-paper pr-3 pl-10.5 text-[16px] placeholder:text-ink-3"
              />
            </label>
            <p role="status" className={cx('px-3.5 text-sm text-ink-2', searching && items.length > 0 && 'pb-2')}>
              {searching && items.length > 0 && (swapped ? `Показано по слову «${swapped}»: похоже, раскладка другая.` : `Нашлось: ${items.length}. Enter копирует открытую.`)}
            </p>
          </div>
        }
        empty={
          <div className="px-3.5 py-5">
            <p className="text-[17px] font-semibold">{elsewhere > 0 ? `Здесь нет, а в других программах нашлось: ${elsewhere}` : 'Ничего не нашлось'}</p>
            <p className="mt-1 text-[15px] text-ink-2">{elsewhere > 0 ? 'Фильтр сверху показывает только одну программу.' : 'Попробуй одно слово: «диск», «порт», «откат» — или начало самой команды.'}</p>
            <Button className="mt-3" onClick={() => patchNotes(elsewhere > 0 ? { program: 'all' } : { query: '', program: 'all' })}>
              {elsewhere > 0 ? 'Искать везде' : 'Очистить поиск'}
            </Button>
          </div>
        }
      />
    </>
  )
}

function RowCopy({ card }: { card: CommandCard }) {
  const text = lineOf(card.run, useNotes((s) => s.own))
  return <CopyIcon text={text} inList />
}
