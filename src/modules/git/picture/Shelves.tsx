import type { ReactNode } from 'react'
import { LayoutGroup, motion } from 'framer-motion'
import { ArrowRight, EyeOff, TriangleAlert, Undo2 } from 'lucide-react'
import { cx } from '@/shared/cx'
import { IconButton } from '@/shared/ui'
import { CommandButton, KIND, type Subject } from './Card'
import type { Dispute, Picture, ShelfFile, ShelvesView } from './view'

interface Act {
  /** Терминал занят редактором: вставлять команду некуда. */
  busy: boolean
  onCommand: (command: string) => void
  onSelect: (subject: Subject) => void
}

const MOVE = { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const }

/** Полка: подпись, вещи и доска, на которой они стоят. */
function Shelf({ title, hint, action, children }: { title: string; hint: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex min-w-0 flex-col border-b-[3px] border-ink pb-1.5">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 className="min-w-0 truncate text-[15px] font-semibold">
          {title} <span className="font-normal text-ink-2">{hint}</span>
        </h3>
        {action}
      </div>
      <div className="flex flex-1 flex-col justify-end">{children}</div>
    </section>
  )
}

const Empty = ({ children }: { children: ReactNode }) => <p className="flex min-h-9 items-center text-[15px] text-ink-3">{children}</p>

/** Одна и та же карточка файла на всех полках: по ней видно, что файл переехал, а не появился новый. */
function FileCard({ id, path, word, tone = 'plain', icon: Icon, onOpen }: { id: string; path: string; word?: string; tone?: 'plain' | 'quiet' | 'old' | 'bad'; icon?: typeof EyeOff; onOpen?: () => void }) {
  const Tag = onOpen ? motion.button : motion.span
  return (
    <Tag
      layoutId={id}
      {...(onOpen && { type: 'button' as const, onClick: onOpen, title: `${path}, ${word}. Щёлкни, чтобы посмотреть правку` })}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ ...MOVE, opacity: { duration: 0.2 } }}
      className={cx(
        'inline-flex min-w-0 items-center gap-1.5 rounded border px-2',
        tone === 'quiet' || tone === 'old' ? 'h-7 text-[13px]' : 'h-9 text-[14px]',
        tone === 'bad' ? 'border-bad bg-bad-soft text-bad' : tone === 'plain' ? 'border-ink-3 bg-paper text-ink hover:bg-sunken' : tone === 'quiet' ? 'border-line bg-sunken text-ink' : 'border-dashed border-steel bg-paper text-ink-3',
      )}
    >
      {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
      <span className="truncate font-mono">{path}</span>
      {/* Тесно - первым ужимается слово: вид правки виден и по значку. */}
      {word && <span className={cx('min-w-0 shrink-[99] truncate', tone !== 'bad' && 'text-ink-2')}>{word}</span>}
    </Tag>
  )
}

const Rows = ({ many, children }: { many: boolean; children: ReactNode }) => <ul className={cx('space-y-1', many && 'max-h-[116px] overflow-x-hidden overflow-y-auto pr-1 [scrollbar-width:thin]')}>{children}</ul>

function FolderShelf({ shelves, tracked, busy, onCommand, onSelect }: { shelves: ShelvesView; tracked: boolean } & Act) {
  const { folder, index, conflicted, ignored } = shelves
  const count = folder.length + conflicted.length + ignored.length
  return (
    <Shelf title="Папка" hint={tracked ? 'что ты правишь' : 'Git о ней не знает'}>
      {count === 0 ? (
        <Empty>Новых правок нет</Empty>
      ) : (
        <Rows many={count > 3}>
          {conflicted.map((path) => (
            <li key={path} className="flex items-center">
              <FileCard id={path} path={path} word="конфликт" tone="bad" icon={TriangleAlert} />
            </li>
          ))}
          {folder.map(({ path, kind }) => {
            const again = index.some((file) => file.path === path)
            return (
              <li key={path} className="flex items-center justify-between gap-1.5">
                <FileCard id={again ? `${path} снова` : path} path={path} word={KIND[kind].word} icon={KIND[kind].icon} onOpen={tracked ? () => onSelect({ kind: 'file', path, place: 'folder' }) : undefined} />
                {tracked && (
                  <CommandButton command={`git add ${path}`} busy={busy} onCommand={onCommand} className="shrink-0 px-2! text-[14px]!">
                    Добавить в индекс
                  </CommandButton>
                )}
              </li>
            )
          })}
          {ignored.map((path) => (
            <li key={path} className="flex items-center" title="Файл назван в .gitignore: Git его не видит и в коммит не возьмёт">
              <FileCard id={path} path={path} word="Git не видит" tone="old" icon={EyeOff} />
            </li>
          ))}
        </Rows>
      )}
    </Shelf>
  )
}

/** Подпись для кнопки «Сделать коммит»: говорит о том, что лежит в индексе, а не «правки». */
export function draftMessage(index: ShelfFile[]): string {
  const [first] = index
  if (!first) return 'Правка'
  if (index.length > 1) return `Правки: ${index.map((file) => file.path).slice(0, 3).join(', ')}`
  return first.kind === 'new' ? `Новый файл ${first.path}` : first.kind === 'deleted' ? `Убран ${first.path}` : `Правка в ${first.path}`
}

function IndexShelf({ picture, busy, onCommand, onSelect }: { picture: Picture } & Act) {
  const { index } = picture.shelves
  const merging = picture.repo?.pending?.kind === 'merge'
  return (
    <Shelf
      title="Индекс"
      hint={index.length === 0 ? 'для коммита' : ''}
      action={
        (index.length > 0 || merging) && (
          <CommandButton command={merging ? 'git commit --no-edit' : `git commit -m "${draftMessage(index)}"`} busy={busy} onCommand={onCommand} className="px-2! text-[14px]!">
            Сделать коммит
          </CommandButton>
        )
      }
    >
      {index.length === 0 ? (
        <Empty>Пусто</Empty>
      ) : (
        <Rows many={index.length > 3}>
          {index.map(({ path, kind }) => (
            <li key={path} className="flex items-center justify-between gap-1.5">
              <FileCard id={path} path={path} word={KIND[kind].word} icon={KIND[kind].icon} onOpen={() => onSelect({ kind: 'file', path, place: 'index' })} />
              <IconButton label={`Убрать из индекса: git restore --staged ${path}`} look="ghost" size="sm" className="size-9!" disabled={busy} onClick={() => onCommand(`git restore --staged ${path}`)}>
                <Undo2 aria-hidden className="size-4" />
              </IconButton>
            </li>
          ))}
        </Rows>
      )}
    </Shelf>
  )
}

function SavedShelf({ shelves }: { shelves: ShelvesView }) {
  const moved = new Set([...shelves.folder, ...shelves.index].map((file) => file.path))
  return (
    <Shelf title="Последний коммит" hint="">
      {shelves.saved.length === 0 ? (
        <Empty>Ещё ни одного</Empty>
      ) : (
        <ul className="flex flex-wrap gap-1">
          {shelves.saved.map((path) => (
            <li key={path} className="flex min-w-0" title={moved.has(path) ? 'Здесь лежит прежняя версия файла' : undefined}>
              <FileCard id={moved.has(path) ? `${path} прежний` : path} path={path} tone={moved.has(path) ? 'old' : 'quiet'} />
            </li>
          ))}
        </ul>
      )}
    </Shelf>
  )
}

const Arrow = ({ word }: { word: string }) => (
  <p aria-hidden className="flex flex-col items-center justify-end pb-3 font-mono text-[13px] leading-4 text-ink-3 @max-[819px]:hidden">
    {word}
    <ArrowRight className="size-4" />
  </p>
)

/** Обе стороны спора рядом: слева своя, справа чужая. */
function Sides({ clash, more, branch, solved, repo, busy, onCommand }: { clash: Dispute | null; more: number; branch: string; solved: string; repo: NonNullable<Picture['repo']> } & Omit<Act, 'onSelect'>) {
  const abort = repo.pending ? `git ${repo.pending.kind} --abort` : 'git merge --abort'
  return (
    <section aria-label="Обе стороны конфликта" className="min-w-0 border-b-[3px] border-bad pb-1.5">
      {clash ? (
        <>
          <h3 className="flex min-h-9 items-center text-[15px] font-semibold">
            Одно место в файле, а версии две{more > 0 && `. И ещё мест: ${more}`}
          </h3>
          <dl className="grid gap-2 @min-[560px]:grid-cols-2">
            {[
              { name: 'Своя сторона', from: branch, lines: clash.ours },
              { name: 'Чужая сторона', from: clash.from, lines: clash.theirs },
            ].map((side) => (
              <div key={side.name} className="min-w-0 rounded bg-bad-soft px-2.5 py-1.5">
                <dt className="text-[14px] text-ink-2">
                  {side.name}, <span className="font-mono text-ink">{side.from}</span>
                </dt>
                <dd className="font-mono text-[14px] leading-5 [overflow-wrap:anywhere]">{side.lines.length > 0 ? side.lines.slice(0, 3).map((line, index) => <p key={index}>{line}</p>) : <p className="text-ink-2">здесь это удалено</p>}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className="flex min-h-9 items-center text-[15px]">Меток в файле больше нет. Осталось сказать Git, что он готов.</p>
      )}
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <CommandButton command={`nano ${solved}`} busy={busy} onCommand={onCommand} className="px-2.5! text-[14px]!">
          Открыть файл
        </CommandButton>
        <CommandButton command={`git add ${solved}`} busy={busy} onCommand={onCommand} className="px-2.5! text-[14px]!">
          Отметить решённым
        </CommandButton>
        <CommandButton command={abort} busy={busy} onCommand={onCommand} className="border-transparent! px-2.5! text-[14px]! text-ink-2">
          Отменить всё
        </CommandButton>
      </div>
    </section>
  )
}

/** Три полки: папка, индекс, последний коммит. При конфликте вместо двух последних видны обе стороны спора. */
export function Shelves({ picture, ...act }: { picture: Picture } & Act) {
  const { shelves, repo } = picture
  const [clash] = shelves.disputes
  const disputed = shelves.conflicted.length > 0 && repo
  return (
    <LayoutGroup id="shelves">
      {/* layoutRoot: карточки едут относительно полок, а не страницы, поэтому не отстают, когда картинка сдвинулась. */}
      <motion.div layoutRoot>
        {disputed ? (
          <div className="grid gap-x-4 gap-y-1 @min-[700px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <FolderShelf shelves={shelves} tracked {...act} />
            <Sides clash={clash ?? null} more={shelves.disputes.length - 1} branch={picture.branch ?? 'HEAD'} solved={clash?.path ?? shelves.conflicted[0]!} repo={repo} busy={act.busy} onCommand={act.onCommand} />
          </div>
        ) : (
          <div className="grid gap-x-2 gap-y-1 @min-[480px]:grid-cols-2 @min-[820px]:grid-cols-[minmax(0,1.62fr)_auto_minmax(0,1fr)_auto_minmax(0,1.02fr)] @max-[819px]:*:first:col-span-full">
            <FolderShelf shelves={shelves} tracked={repo !== null} {...act} />
            <Arrow word="add" />
            <IndexShelf picture={picture} {...act} />
            <Arrow word="commit" />
            <SavedShelf shelves={shelves} />
          </div>
        )}
      </motion.div>
    </LayoutGroup>
  )
}
