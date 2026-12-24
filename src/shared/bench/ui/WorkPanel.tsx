import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Check, CircleCheck, CornerDownLeft, FileText, Lightbulb, MessageSquareQuote, Search, TriangleAlert, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { DEV_LEVELS } from '@/shared/devops/lessons'
import { workInfo, worksIn, type WorkId } from '@/shared/devops/works'
import { lessonHref, lessonInfo } from '@/shared/lessons'
import { Button, Panel, Rich, Segmented } from '@/shared/ui'
import { useApp } from '@/store'
import { fixState, type Active, type Bench } from '../createBench'
import type { FixDef, LearnDef, StepFile } from '../types'

/** Урок попросил начать задание: раздел выполняет просьбу, когда открылся. */
export function usePendingWork<S>(useBench: Bench<S>) {
  const pending = useApp((s) => s.pendingDevWork)
  useEffect(() => {
    if (!pending || workInfo(pending).place !== useBench.config.place) return
    useApp.getState().requestDevWork(null)
    useBench.getState().begin(pending)
  }, [pending, useBench])
}

const Quiet = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <Button look="ghost" onClick={onClick} className="px-3!">
    {children}
  </Button>
)

const Lines = ({ items, numbered }: { items: string[]; numbered?: boolean }) => {
  const List = numbered ? 'ol' : 'ul'
  return (
    <List className={cx('space-y-1 pl-5 text-[15px] marker:text-ink-3', numbered ? 'list-decimal' : 'list-disc')}>
      {items.map((line) => (
        <li key={line}>
          <Rich text={line} />
        </li>
      ))}
    </List>
  )
}

// ---------- список ----------

const TABS = [
  { value: 'learn', label: 'Задания: научиться' },
  { value: 'fix', label: 'Поломки: починить' },
] as const

const ABOUT = {
  learn: 'По шагам, с пояснением к каждой команде. Стенд станет таким, какой нужен заданию.',
  fix: 'Всё уже сломано, подсветки нет. Ищи причину, как на работе: подсказки открываются по одной.',
}

function List<S>({ useBench }: { useBench: Bench<S> }) {
  const tab = useBench((s) => s.tab)
  const done = useApp((s) => s.worksDone)
  const { begin, setTab } = useBench.getState()
  const works = worksIn(useBench.config.place).filter((work) => useBench.def(work.id))
  const kinds = TABS.filter(({ value }) => works.some((work) => work.kind === value))
  const shown = works.filter((work) => work.kind === tab)
  const next = shown.find((work) => !done[work.id])
  return (
    <div className="space-y-3">
      {kinds.length > 1 && <Segmented label="Чем заняться" options={[...kinds]} value={tab} onChange={setTab} />}
      <Panel aria-label={tab === 'learn' ? 'Задания' : 'Поломки'} className="p-4 pb-1">
        <p className="text-sm text-ink-2">{ABOUT[tab]}</p>
        <ol className="mt-2 divide-y divide-line border-t border-line">
          {shown.map((work, index) => (
            <li key={work.id} aria-current={work === next ? 'step' : undefined} className="grid grid-cols-[1.75rem_1fr_auto] items-center gap-x-3 py-2">
              <span aria-hidden className={cx('grid size-7 place-items-center rounded-md text-[15px] font-semibold tabular-nums', work === next ? 'bg-tape' : done[work.id] ? 'bg-ok-soft text-ok' : 'bg-ink/8 text-ink-2')}>
                {done[work.id] ? <Check className="size-4.5" /> : index + 1}
              </span>
              <div className="min-w-0">
                <h3 className="text-[15px] leading-snug font-semibold">
                  {work.title}
                  {done[work.id] && <span className="sr-only">, сделано</span>}
                </h3>
                <p className="text-sm leading-snug text-ink-2">{work.kind === 'learn' ? work.result : `Ступень ${DEV_LEVELS.find((level) => level.id === work.level)!.number}. ${DEV_LEVELS.find((level) => level.id === work.level)!.title}`}</p>
              </div>
              <Button look={work === next ? 'primary' : 'secondary'} size="sm" className="min-h-9" aria-label={`${done[work.id] ? 'Ещё раз' : work.kind === 'learn' ? 'Начать' : 'Взять'}: ${work.title}`} onClick={() => begin(work.id)}>
                {done[work.id] ? 'Ещё раз' : work.kind === 'learn' ? 'Начать' : 'Взять'}
              </Button>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  )
}

// ---------- задание по шагам ----------

function FileCard({ file }: { file: StepFile }) {
  const lines = file.text.replace(/\n$/, '').split('\n')
  return (
    <details open className="group overflow-hidden rounded-lg border border-line">
      <summary className="flex cursor-pointer items-center gap-2 bg-sunken px-3 py-1.5 font-mono text-[13px] [&::-webkit-details-marker]:hidden">
        <FileText aria-hidden className="size-4 shrink-0 text-ink-2" />
        <span className="min-w-0 flex-1 truncate">{file.path}</span>
      </summary>
      <ol className="max-h-72 overflow-auto py-1.5 text-[13px]">
        {lines.map((line, index) => {
          const note = file.notes?.find((item) => item.line === index + 1)
          return (
            <li key={index} className={cx('px-3', note && 'bg-tape-soft/45')}>
              <span className="block font-mono leading-5 whitespace-pre">{line || ' '}</span>
              {note && (
                <span className="block pb-1 text-[14px] leading-snug text-ink-2">
                  <Rich text={note.text} />
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </details>
  )
}

/** Команды шага: щелчок вставляет строку в терминал. Лентой отмечена та, до которой ещё не дошли. */
function StepCommands({ commands, given, busy, onInsert }: { commands: string[]; given: string[]; busy: boolean; onInsert: (command: string) => void }) {
  // Одна и та же строка может понадобиться дважды: каждую набранную засчитываем один раз.
  const left = [...given]
  const typed = commands.map((command) => {
    const at = left.indexOf(command)
    if (at >= 0) left.splice(at, 1)
    return at >= 0
  })
  const next = typed.indexOf(false)
  return (
    <ul aria-label="Команды шага" className="space-y-1.5">
      {commands.map((command, index) => (
        <li key={index}>
          <button
            type="button"
            disabled={busy}
            onClick={() => onInsert(command)}
            title="Вставить в терминал"
            className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors duration-150 disabled:opacity-60', index === next ? 'bg-ink text-white hover:bg-ink-2' : 'bg-ink/8 text-ink-2 hover:bg-ink/14')}
          >
            <span className="min-w-0 flex-1 font-mono text-[14px] [overflow-wrap:anywhere]">{command}</span>
            {typed[index] ? <Check aria-label="уже набрано" className="size-4 shrink-0" /> : <span className={cx('shrink-0 text-sm font-medium', index === next && 'text-tape')}>Вставить</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

function StepView<S>({ useBench, def, active }: { useBench: Bench<S>; def: LearnDef<S>; active: Active<S> }) {
  const { setDraft, leave } = useBench.getState()
  const editing = useBench((s) => s.editor !== null)
  const step = def.steps[active.step]!
  return (
    // Над терминалом колонка низкая и широкая: слева смысл шага, справа команды. Сбоку от терминала всё идёт подряд.
    <Panel aria-label="Задание по шагам" className="grid gap-x-6 gap-y-3 p-4 min-[700px]:max-[1099px]:grid-cols-[minmax(0,1fr)_minmax(0,350px)]">
      <header className="min-[700px]:max-[1099px]:col-span-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[17px] leading-snug font-semibold">{workInfo(def.id).title}</h2>
          <p className="shrink-0 text-sm text-ink-2 tabular-nums">
            Шаг {active.step + 1} из {def.steps.length}
          </p>
        </div>
        <div aria-hidden className="mt-1.5 flex gap-1">
          {def.steps.map((item, index) => (
            <span key={item.id} className={cx('h-1.5 flex-1 rounded-full', index < active.step ? 'bg-ink' : index === active.step ? 'bg-tape' : 'bg-ink/12')} />
          ))}
        </div>
      </header>

      <div className="space-y-3">
        <div aria-live="polite">
          {active.saw ? (
            <p className="flex gap-2.5 rounded-lg bg-ok-soft px-3 py-2 text-[15px]">
              <Check aria-hidden className="mt-0.5 size-4.5 shrink-0 text-ok" strokeWidth={2.5} />
              <span>
                <Rich text={active.saw} />
              </span>
            </p>
          ) : (
            <p className="text-[15px] text-ink-2">
              <Rich text={def.intro} />
            </p>
          )}
        </div>
        <div className="space-y-2">
          <h3 className="text-xl leading-tight font-semibold text-balance">
            <Rich text={step.ask} />
          </h3>
          <p className="text-[16px] leading-normal">
            <Rich text={step.why} />
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {step.commands && <StepCommands commands={step.commands} given={active.ran.map((ran) => ran.line)} busy={editing} onInsert={setDraft} />}
        {step.file && <FileCard file={step.file} />}
        {active.slip && (
          <p role="alert" className="flex gap-2 rounded-lg bg-bad-soft px-3 py-2 text-[15px]">
            <TriangleAlert aria-hidden className="mt-0.5 size-4.5 shrink-0 text-bad" />
            <span>
              <Rich text={active.slip} />
            </span>
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm text-ink-2">
            {step.commands && (
              <>
                <CornerDownLeft aria-hidden className="size-4" />
                Вставь или набери и нажми Enter
              </>
            )}
          </p>
          <Quiet onClick={leave}>Выйти</Quiet>
        </div>
      </div>
    </Panel>
  )
}

/** Следующее несделанное задание того же вида. */
function useNext<S>(useBench: Bench<S>, id: WorkId) {
  const done = useApp((s) => s.worksDone)
  const works = worksIn(useBench.config.place).filter((work) => work.kind === workInfo(id).kind && useBench.def(work.id))
  const at = works.findIndex((work) => work.id === id)
  return [...works.slice(at + 1), ...works.slice(0, at)].find((work) => !done[work.id])
}

function LearnDone<S>({ useBench, def }: { useBench: Bench<S>; def: LearnDef<S> }) {
  const next = useNext(useBench, def.id)
  const { begin, leave } = useBench.getState()
  const last = def.steps.at(-1)?.saw
  return (
    <Panel aria-label="Задание выполнено" className="space-y-3 p-4">
      <h2 className="text-xl leading-tight font-semibold">
        <span className="flex items-center gap-2 text-[15px] text-ok">
          <CircleCheck aria-hidden className="size-5" />
          Задание выполнено
        </span>
        {workInfo(def.id).title}
      </h2>
      {last && (
        <p className="text-[15px]">
          <Rich text={last} />
        </p>
      )}
      <div>
        <h3 className="text-[15px] font-semibold">Что унести с собой</h3>
        <Lines items={def.outro} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {next && (
          <Button look="primary" onClick={() => begin(next.id)}>
            Дальше: {next.title}
          </Button>
        )}
        <Quiet onClick={leave}>К списку</Quiet>
      </div>
    </Panel>
  )
}

// ---------- поломка ----------

function FixView<S>({ useBench, def, active }: { useBench: Bench<S>; def: FixDef<S>; active: Active<S> }) {
  const state = useBench((s) => s.state)
  const { openHint, finish, leave } = useBench.getState()
  const lastHint = useRef<HTMLLIElement>(null)
  // Новая подсказка встаёт под остальными: в невысокой колонке её иначе не заметить.
  useEffect(() => {
    lastHint.current?.scrollIntoView({ block: 'nearest' })
  }, [active.hints])
  const work = workInfo(def.id)
  const { failed, careless, ready } = fixState(def, state, active.start)
  return (
    <Panel aria-label="Поломка" className="space-y-3.5 p-4">
      <h2 className="text-xl leading-tight font-semibold">{work.title}</h2>
      {work.kind === 'fix' && (
        <blockquote className="flex gap-2.5 rounded-lg bg-sunken px-3 py-2.5 text-[15px]">
          <MessageSquareQuote aria-hidden className="mt-0.5 size-4.5 shrink-0 text-ink-2" />
          <span>
            <span className="block text-sm text-ink-2">{work.from}</span>
            {work.text}
          </span>
        </blockquote>
      )}
      <div>
        <h3 className="text-[15px] font-semibold">Что уже известно</h3>
        <Lines items={def.known} />
      </div>
      <div>
        <h3 className="text-[15px] font-semibold">Проверка снаружи</h3>
        <ul className="mt-1 space-y-1 text-[15px]">
          {def.checks.map((check) => {
            const ok = !failed.includes(check)
            const Icon = ok ? Check : X
            return (
              <li key={check.text} className="flex gap-2">
                <Icon aria-label={ok ? 'Работает' : 'Не работает'} className={cx('mt-0.5 size-4.5 shrink-0', ok ? 'text-ok' : 'text-bad')} strokeWidth={2.5} />
                {check.text}
              </li>
            )
          })}
        </ul>
      </div>
      {active.hints > 0 && (
        <ol aria-label="Подсказки" className="space-y-2">
          {def.hints.slice(0, active.hints).map((hint, index) => (
            <li key={hint} ref={index === active.hints - 1 ? lastHint : undefined} className="flex scroll-mb-24 gap-2 rounded-lg bg-tape-soft px-3 py-2 text-[15px]">
              <Lightbulb aria-hidden className="mt-0.5 size-4.5 shrink-0" />
              <span>
                <Rich text={hint} />
              </span>
            </li>
          ))}
        </ol>
      )}
      {/* Кнопки нужны всегда: в невысокой колонке они прилипают к низу. */}
      <div className="sticky bottom-0 -mx-4 -mb-4 space-y-2 rounded-b-xl bg-paper px-4 pt-1 pb-4">
        <div aria-live="polite" className="empty:hidden">
          {ready && (
            <p className="flex gap-2 rounded-lg bg-ok-soft px-3 py-2 text-[15px] font-medium">
              <CircleCheck aria-hidden className="mt-0.5 size-4.5 shrink-0 text-ok" />
              Всё снова работает. Можно звонить и закрывать.
            </p>
          )}
          {careless && (
            <p className="flex gap-2 rounded-lg bg-bad-soft px-3 py-2 text-[15px]">
              <TriangleAlert aria-hidden className="mt-0.5 size-4.5 shrink-0 text-bad" />
              <span>
                Работает, но закрывать рано. <Rich text={careless} />
              </span>
            </p>
          )}
          {!ready && !careless && active.ran.length > 0 && active.hints === 0 && (
            <p className="flex gap-2 text-[15px] text-ink-2">
              <Search aria-hidden className="mt-0.5 size-4.5 shrink-0" />
              Иди по порядку: что ещё работает, а что уже нет. Где граница, там и причина.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {ready ? (
            <Button look="primary" onClick={() => finish(false)}>
              Закрыть поломку
            </Button>
          ) : active.hints < def.hints.length ? (
            <Button onClick={openHint}>
              <Lightbulb aria-hidden className="size-4.5" />
              {active.hints === 0 ? 'Подсказка' : 'Ещё подсказка'}
            </Button>
          ) : (
            <Button onClick={() => finish(true)}>Показать разбор</Button>
          )}
          <Quiet onClick={leave}>Отложить</Quiet>
        </div>
      </div>
    </Panel>
  )
}

function Debrief<S>({ useBench, def, gaveUp }: { useBench: Bench<S>; def: FixDef<S>; gaveUp: boolean }) {
  const next = useNext(useBench, def.id)
  const { begin, leave } = useBench.getState()
  const { cause, path, prevent, lesson } = def.debrief
  return (
    <Panel aria-label="Разбор поломки" className="space-y-3.5 p-4">
      <h2 className="text-xl leading-tight font-semibold">
        {!gaveUp && (
          <span className="flex items-center gap-2 text-[15px] text-ok">
            <CircleCheck aria-hidden className="size-5" />
            Починено
          </span>
        )}
        {workInfo(def.id).title}
      </h2>
      <div className="space-y-1 text-[15px]">
        <h3 className="font-semibold">Что было</h3>
        <p>
          <Rich text={cause} />
        </p>
      </div>
      <div className="space-y-1 text-[15px]">
        <h3 className="font-semibold">Как найти за минуту</h3>
        <Lines items={path} numbered />
      </div>
      <div className="space-y-1 text-[15px]">
        <h3 className="font-semibold">Чтобы не повторилось</h3>
        <p>
          <Rich text={prevent} />
        </p>
      </div>
      <p className="text-[15px]">
        Подробно об этом урок{' '}
        <a href={lessonHref(lesson)} className="font-medium underline underline-offset-4 hover:bg-tape-soft">
          «{lessonInfo(lesson).title}»
        </a>
        .
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {gaveUp && <Button onClick={() => begin(def.id)}>Починить самому</Button>}
        {next && (
          <Button look="primary" onClick={() => begin(next.id)}>
            Следующая поломка
          </Button>
        )}
        <Quiet onClick={leave}>К списку</Quiet>
      </div>
    </Panel>
  )
}

/** Колонка заданий: список, текущий шаг, поломка или разбор. */
export function WorkPanel<S>({ useBench }: { useBench: Bench<S> }) {
  usePendingWork(useBench)
  const active = useBench((s) => s.active)
  const closed = useBench((s) => s.closed)
  const top = useRef<HTMLDivElement>(null)
  // Главное всегда сверху: сменился шаг или задание - колонка возвращается к началу.
  const subject = active ? `${active.id} ${active.step}` : (closed?.id ?? 'list')
  useLayoutEffect(() => {
    const column = top.current?.parentElement
    if (column) column.scrollTop = 0
  }, [subject])

  const def = active ? useBench.def(active.id) : closed ? useBench.def(closed.id) : undefined
  return (
    <div ref={top}>
      {!def && <List useBench={useBench} />}
      {active && def?.kind === 'learn' && <StepView useBench={useBench} def={def} active={active} />}
      {active && def?.kind === 'fix' && <FixView useBench={useBench} def={def} active={active} />}
      {!active && closed && def?.kind === 'learn' && <LearnDone useBench={useBench} def={def} />}
      {!active && closed && def?.kind === 'fix' && <Debrief useBench={useBench} def={def} gaveUp={closed.gaveUp} />}
    </div>
  )
}
