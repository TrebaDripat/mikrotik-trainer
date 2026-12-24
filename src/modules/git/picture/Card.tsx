import { useEffect, useRef, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { FileMinus, FilePen, FilePlus, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Code, IconButton } from '@/shared/ui'
import { headId } from '@/core/git'
import { changesBetween, changesOf, nameOf, whenText, type Change } from './changes'
import type { FileKind, Picture } from './view'

/** О чём открыта карточка. */
export type Subject =
  | { kind: 'commit'; id: string }
  | { kind: 'branch'; name: string }
  | { kind: 'remote'; name: string }
  | { kind: 'server' }
  /** Файл на полке «Папка» или «Индекс»: чем он отличается от того, что правее. */
  | { kind: 'file'; path: string; place: 'folder' | 'index' }

export const KIND = {
  new: { word: 'новый', icon: FilePlus },
  modified: { word: 'изменён', icon: FilePen },
  deleted: { word: 'удалён', icon: FileMinus },
} as const satisfies Record<FileKind, { word: string; icon: typeof FilePlus }>

/** Кнопка ничего не делает втихую: ставит команду в строку терминала, а Enter нажимает ученик. */
export function CommandButton({ command, children, busy, onCommand, className }: { command: string; children: ReactNode; busy: boolean; onCommand: (command: string) => void; className?: string }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => onCommand(command)}
      title={`Вставить в терминал: ${command}`}
      className={cx('inline-flex min-h-9 items-center gap-2 rounded-lg border border-line bg-paper px-3 py-1 text-left text-[15px] font-medium transition-colors duration-150 hover:border-ink-3 hover:bg-sunken disabled:opacity-50', className)}
    >
      {children}
    </button>
  )
}

/** Кнопка с командой рядом: видно, что именно попадёт в терминал. */
const Offer = ({ text, command, busy, onCommand }: { text: string; command: string; busy: boolean; onCommand: (command: string) => void }) => (
  <CommandButton command={command} busy={busy} onCommand={onCommand}>
    {text}
    <Code className="text-[13px]!">{command}</Code>
  </CommandButton>
)

function ChangeView({ change }: { change: Change }) {
  const { icon: Icon, word } = KIND[change.kind]
  return (
    <li>
      <p className="flex items-center gap-1.5 text-[14px]">
        <Icon aria-hidden className="size-4 text-ink-2" />
        <span className="font-mono">{change.path}</span>
        <span className="text-ink-2">{word}</span>
      </p>
      <ol className="mt-0.5 overflow-x-auto rounded bg-sunken py-1 font-mono text-[13px] leading-5">
        {change.lines.map((line, index) => (
          <li key={index} className={cx('px-2 whitespace-pre', line.sign === '+' ? 'bg-ok-soft text-ok' : line.sign === '-' ? 'bg-bad-soft text-bad' : 'text-ink-2')}>
            {line.sign} {line.text}
          </li>
        ))}
      </ol>
    </li>
  )
}

interface Shown {
  title: ReactNode
  text: ReactNode
  body?: ReactNode
  offers: { text: string; command: string }[]
}

function commitCard(picture: Picture, id: string, now: number): Shown | null {
  const repo = picture.repo
  const commit = repo?.commits[id]
  const dot = picture.dots.find((item) => item.commit.id === id)
  if (!repo || !commit || !dot) return null
  const changes = changesOf(repo, commit)
  const joins = commit.parents.length > 1
  return {
    title: (
      <>
        {!dot.lost && <span className="mr-2 font-mono text-[15px] font-normal text-ink-2">{dot.short}</span>}
        {commit.message.split('\n')[0]}
      </>
    ),
    text: dot.lost ? (
      <>
        {nameOf(commit.author)}, {whenText(commit.at, now)}. Ни одна ветка сюда больше не ведёт, поэтому <Code>git log</Code> этот коммит не покажет. Его номер помнит <Code>git reflog</Code>: по нему можно вернуться.
      </>
    ) : (
      <>
        {nameOf(commit.author)}, {whenText(commit.at, now)}.{joins && ' Слияние: у этого коммита два родителя.'}
      </>
    ),
    body: (
      <>
        <h4 className="text-[15px] font-semibold">{joins ? 'Что пришло со второй веткой' : 'Что поменялось'}</h4>
        {changes.length > 0 ? (
          <ul className="mt-1 space-y-2">
            {changes.map((change) => (
              <ChangeView key={change.path} change={change} />
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-ink-2">Файлы те же, что и до него.</p>
        )}
      </>
    ),
    offers: dot.lost ? [{ text: 'Открыть журнал', command: 'git reflog' }] : [{ text: 'То же в терминале', command: `git show ${dot.short}` }],
  }
}

function branchCard(picture: Picture, name: string): Shown | null {
  const id = picture.repo?.branches[name]
  if (id === undefined) return null
  const here = picture.branch === name
  const target = picture.repo?.commits[id]?.message.split('\n')[0]
  return {
    title: <>Ветка {name}</>,
    text: here ? (
      <>Ты стоишь на ней: следующий коммит сдвинет эту метку вперёд. Сама ветка — только метка, сейчас она указывает на «{target}».</>
    ) : (
      <>Метка на коммите «{target}». Переключишься на неё, и файлы в папке станут такими, какими их помнит этот коммит.</>
    ),
    offers: here
      ? [{ text: 'Какие есть ветки', command: 'git branch' }]
      : [
          { text: 'Переключиться', command: `git switch ${name}` },
          ...(picture.branch ? [{ text: `Влить в ${picture.branch}`, command: `git merge ${name} --no-edit` }] : []),
        ],
  }
}

const remoteCard = (name: string): Shown => ({
  title: <span className="font-mono">{name}</span>,
  text: (
    <>
      Здесь стояла ветка сервера, когда твоя копия говорила с ним в последний раз. Коллеги могли уже отдать новое, а метка об этом не знает: двигают её только <Code>git fetch</Code>, <Code>git pull</Code> и <Code>git push</Code>.
    </>
  ),
  offers: [{ text: 'Узнать новости', command: 'git fetch' }],
})

function fileCard(picture: Picture, path: string, place: 'folder' | 'index'): Shown | null {
  const repo = picture.repo
  if (!repo) return null
  const saved = repo.commits[headId(repo) ?? '']?.files ?? {}
  const [before, after] = place === 'folder' ? [repo.index, picture.files] : [saved, repo.index]
  const pick = (files: Record<string, string>) => (files[path] === undefined ? {} : { [path]: files[path] })
  const [change] = changesBetween(pick(before), pick(after))
  if (!change) return null
  const fresh = change.kind === 'new'
  return {
    title: <span className="font-mono">{path}</span>,
    text:
      place === 'index' ? (
        'Лежит в индексе и войдёт в следующий коммит именно таким.'
      ) : fresh ? (
        <>
          Git видит файл впервые и пока за ним не следит. В коммит он попадёт только после <Code>git add</Code>.
        </>
      ) : (
        'Правка есть только в папке. Выбросишь её — вернуть будет неоткуда.'
      ),
    body: (
      <ul>
        <ChangeView change={change} />
      </ul>
    ),
    offers:
      place === 'index'
        ? [
            { text: 'То же в терминале', command: `git diff --staged ${path}` },
            { text: 'Убрать из индекса', command: `git restore --staged ${path}` },
          ]
        : fresh
          ? [{ text: 'Добавить в индекс', command: `git add ${path}` }]
          : [
              { text: 'То же в терминале', command: `git diff ${path}` },
              { text: 'Выбросить правку', command: `git restore ${path}` },
            ],
  }
}

function serverCard(picture: Picture): Shown | null {
  if (!picture.server) return null
  const { url, fresh, unsent } = picture.server
  const word = (count: number) => `${count} ${plural(count, 'коммит', 'коммита', 'коммитов')}`
  return {
    title: 'Общий сервер',
    text: (
      <>
        Через него обмениваются работой, адрес <Code>{url}</Code>.{' '}
        {fresh > 0 ? `Там ${word(fresh)}, которых у тебя ещё нет.` : 'Всё, что там есть, есть и у тебя.'} {unsent > 0 ? `Твоих ещё не отдано: ${word(unsent)}.` : 'Твоя работа вся там.'}
      </>
    ),
    offers: [
      { text: 'Узнать новости', command: 'git fetch' },
      { text: 'Забрать к себе', command: 'git pull' },
      { text: 'Отдать своё', command: 'git push' },
    ],
  }
}

const shownOf = (picture: Picture, subject: Subject, now: number): Shown | null =>
  subject.kind === 'commit' ? commitCard(picture, subject.id, now) : subject.kind === 'branch' ? branchCard(picture, subject.name) : subject.kind === 'remote' ? remoteCard(subject.name) : subject.kind === 'file' ? fileCard(picture, subject.path, subject.place) : serverCard(picture)

/** Карточка поверх полок и терминала: место в картинке она не занимает. */
export function Card({ picture, subject, now, busy, onCommand, onClose }: { picture: Picture; subject: Subject; now: number; busy: boolean; onCommand: (command: string) => void; onClose: () => void }) {
  const card = useRef<HTMLElement>(null)
  useEffect(() => card.current?.focus({ preventScroll: true }), [subject])
  const shown = shownOf(picture, subject, now)
  if (!shown) return null
  return (
    <motion.section
      ref={card}
      tabIndex={-1}
      aria-label="Подробности"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
      className="absolute inset-x-0 top-0 z-20 max-h-[360px] overflow-y-auto rounded-xl border border-ink-3 bg-paper p-4 shadow-panel outline-none"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[17px] leading-snug font-semibold">{shown.title}</h3>
        <IconButton label="Закрыть" look="ghost" size="sm" className="-mt-1.5 -mr-1.5 size-9!" onClick={onClose}>
          <X aria-hidden className="size-4.5" />
        </IconButton>
      </div>
      <p className="mt-0.5 max-w-[70ch] text-[15px] text-ink-2">{shown.text}</p>
      {shown.body && <div className="mt-2.5">{shown.body}</div>}
      <div className="mt-3 flex flex-wrap gap-2">
        {shown.offers.map((offer) => (
          <Offer key={offer.command} {...offer} busy={busy} onCommand={onCommand} />
        ))}
      </div>
    </motion.section>
  )
}
