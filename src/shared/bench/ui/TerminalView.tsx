import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Eraser } from 'lucide-react'
import { cx } from '@/shared/cx'
import { spans } from '../ansi'
import type { Bench, ScreenItem } from '../createBench'
import { Editor } from './Editor'
import { ExplainLine } from './ExplainLine'

const COLOR: Record<number, string> = { 1: 'font-semibold text-white', 31: 'text-[#ff9d94]', 32: 'text-[#74d79f]', 33: 'text-[#f3cf76]', 34: 'text-[#93bcff]', 36: 'text-[#82dbe0]' }

const Text = ({ text }: { text: string }) => spans(text).map((span, index) => (span.code ? <span key={index} className={COLOR[span.code]}>{span.text}</span> : span.text))

const Item = memo(function Item({ item }: { item: ScreenItem }) {
  if (item.kind === 'note') return <p className="my-1 font-sans text-[15px] text-[#f3cf76]">{item.text}</p>
  return (
    <p className={cx('[overflow-wrap:anywhere] whitespace-pre-wrap', item.kind === 'in' && 'text-white')}>
      {item.kind === 'in' && <span className="text-[#74d79f]">{item.prompt} </span>}
      {item.kind === 'in' ? item.text : <Text text={item.text} />}
    </p>
  )
})

/** Экран учебного терминала: ответы, строка ввода и разбор команды под ней. */
export function TerminalView<S>({ useBench, title, className }: { useBench: Bench<S>; title: string; className?: string }) {
  const screen = useBench((s) => s.screen)
  const draft = useBench((s) => s.draft)
  const state = useBench((s) => s.state)
  const typed = useBench((s) => s.typed)
  const editor = useBench((s) => s.editor)
  const { enter, setDraft } = useBench.getState()
  const { config } = useBench
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)
  /** Где стоим в истории ввода; длина истории - на пустой строке внизу. */
  const [at, setAt] = useState<number | null>(null)
  /** Варианты продолжения, если их несколько. */
  const [choices, setChoices] = useState<string[]>([])

  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [screen, choices, editor])

  // Команду вставили щелчком из задания: курсор сразу в строке, осталось нажать Enter.
  const own = useRef(draft)
  useEffect(() => {
    if (draft && draft !== own.current) input.current?.focus({ preventScroll: true })
    own.current = draft
  }, [draft])

  const change = (text: string) => {
    own.current = text
    setDraft(text)
    setChoices([])
  }

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const from = at ?? typed.length
      const to = Math.max(0, Math.min(typed.length, from + (event.key === 'ArrowUp' ? -1 : 1)))
      setAt(to)
      change(typed[to] ?? '')
    } else if (event.key === 'Tab' && !event.shiftKey && draft.trim() && config.complete) {
      // На пустой строке Tab уводит дальше по странице, как обычно: из терминала можно выйти клавиатурой.
      const words = config.complete(state, draft)
      if (words.length === 0) return
      event.preventDefault()
      const last = draft.slice(draft.lastIndexOf(' ') + 1)
      const common = words.reduce((a, b) => {
        let same = 0
        while (same < a.length && a[same] === b[same]) same++
        return a.slice(0, same)
      })
      if (common.length > last.length) change(draft.slice(0, draft.length - last.length) + common + (words.length === 1 && !common.endsWith('/') ? ' ' : ''))
      else setChoices(words)
    } else if (event.ctrlKey && event.code === 'KeyL') {
      event.preventDefault()
      enter('clear')
    } else if (event.ctrlKey && event.code === 'KeyC' && input.current?.selectionStart === input.current?.selectionEnd) change('')
  }

  return (
    <section aria-label="Терминал" className={cx('flex min-h-0 flex-col overflow-hidden rounded-xl bg-ink text-[#d8e2e7]', className)}>
      <header className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-white/12 pr-1.5 pl-4">
        <h2 className="truncate font-mono text-[14px] text-steel">{title}</h2>
        <button type="button" title="Очистить экран" aria-label="Очистить экран" onClick={() => enter('clear')} className="grid size-8 place-items-center rounded-md text-steel transition-colors duration-150 hover:bg-white/12 hover:text-white">
          <Eraser aria-hidden className="size-4" />
        </button>
      </header>
      {editor ? (
        <Editor key={editor.path} useBench={useBench} file={editor} />
      ) : (
        // Щелчок мимо текста ставит курсор в строку ввода, как в настоящем терминале. Клавиатуре это не нужно: до строки доходит Tab.
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div
          ref={log}
          onClick={() => {
            if (!getSelection()?.toString()) input.current?.focus({ preventScroll: true })
          }}
          // relative: скрытая подпись строки ввода стоит абсолютно и без него растягивала бы страницу на длину журнала.
          className="relative min-h-0 flex-1 cursor-text overflow-y-auto px-4 py-3 font-mono text-[14px] leading-[1.55] [scrollbar-color:#43535e_transparent] [scrollbar-width:thin]"
        >
          <div role="log" aria-label="Ответы команд">
            {screen.map((item) => (
              <Item key={item.id} item={item} />
            ))}
          </div>
          {choices.length > 0 && <p className="text-steel">{choices.map((word) => word.replace(/(.)\/$/, '$1/').split('/').slice(word.endsWith('/') ? -2 : -1).join('/')).join('   ')}</p>}
          <form
            className="flex items-baseline gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              setAt(null)
              setChoices([])
              own.current = ''
              enter(draft)
            }}
          >
            <label htmlFor={`line-${config.place}`} className="shrink-0 whitespace-pre text-[#74d79f]">
              {config.prompt(state)}
              <span className="sr-only">, строка ввода</span>
            </label>
            <input
              ref={input}
              id={`line-${config.place}`}
              value={draft}
              onChange={(event) => change(event.target.value)}
              onKeyDown={onKey}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-white caret-tape outline-none focus-visible:shadow-none focus-visible:outline-none"
            />
          </form>
        </div>
      )}
      {!editor && <ExplainLine line={draft.trim() || (typed.at(-1) ?? '')} typing={draft.trim() !== ''} manuals={config.manuals} />}
    </section>
  )
}
