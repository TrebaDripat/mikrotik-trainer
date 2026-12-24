import { useMemo, useRef, useState } from 'react'
import { Laptop, Server } from 'lucide-react'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Panel } from '@/shared/ui'
import { useGit } from './bench'
import { Card, CommandButton, type Subject } from './picture/Card'
import { History } from './picture/History'
import { SERVER_HEIGHT } from './picture/layout'
import { Shelves } from './picture/Shelves'
import { pictureOf, type Picture, type ServerView } from './picture/view'

const serverWord = ({ fresh, unsent }: ServerView) => (fresh > 0 && unsent > 0 ? `забрать ${fresh}, отдать ${unsent}` : fresh > 0 ? `у тебя нет: ${fresh}` : unsent > 0 ? `ещё не отдано: ${unsent}` : 'всё как у тебя')

/** Чей ряд: сервер сверху, своя копия под ним. */
function Owners({ picture, onServer }: { picture: Picture; onServer: () => void }) {
  const { server, branch, busy, shelves } = picture
  return (
    <div className="text-[13px] leading-4 whitespace-nowrap @max-[559px]:mb-2 @max-[559px]:flex @max-[559px]:justify-between @max-[559px]:gap-4">
      {server && (
        <button type="button" onClick={onServer} title="Что такое общий сервер" style={{ minHeight: SERVER_HEIGHT }} className="-ml-1.5 block w-full rounded px-1.5 text-left text-wan transition-colors duration-150 hover:bg-wan-soft @min-[560px]:mb-[7px]">
          <span className="flex items-center gap-1.5 text-[15px] leading-5 font-semibold">
            <Server aria-hidden className="size-4" />
            Сервер
          </span>
          {serverWord(server)}
        </button>
      )}
      <div className="@min-[560px]:pt-1.5">
        <p className="flex items-center gap-1.5 text-[15px] leading-5 font-semibold">
          <Laptop aria-hidden className="size-4" />
          Твоя копия
        </p>
        <p className={cx('mt-0.5 whitespace-normal', shelves.conflicted.length > 0 ? 'font-semibold text-bad' : 'text-ink-2')}>{busy ?? (branch ? `ветка ${branch}` : '')}</p>
      </div>
    </div>
  )
}

/** Истории ещё нет: до git init или до первого коммита. */
function NoHistory({ picture, busy, onCommand }: { picture: Picture; busy: boolean; onCommand: (command: string) => void }) {
  const name = picture.folder.split('/').at(-1)
  return (
    <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[15px]">
      {picture.repo ? (
        <p>
          <b className="font-semibold">История пока пустая.</b> Первый кружок появится здесь после первого коммита.
        </p>
      ) : (
        <>
          <p>
            <b className="font-semibold">Папка {name} самая обычная.</b> Прошлых версий у неё нет, вернуться не к чему.
          </p>
          <CommandButton command="git init" busy={busy} onCommand={onCommand}>
            Завести историю
          </CommandButton>
        </>
      )}
    </div>
  )
}

function summary({ branch, dots, shelves, busy }: Picture): string {
  const count = dots.filter((dot) => !dot.lost).length
  return `${branch ? `Ветка ${branch}` : 'Без ветки'}, ${count} ${plural(count, 'коммит', 'коммита', 'коммитов')}. В папке правок: ${shelves.folder.length}, в индексе: ${shelves.index.length}.${busy ? ` Сейчас: ${busy}.` : ''}`
}

/** Живая картинка хранилища: история кружками и линиями, под ней три полки. Кнопки только вставляют команды в терминал. */
export function GitPicture() {
  const state = useGit((s) => s.state)
  const busy = useGit((s) => s.editor !== null)
  const picture = useMemo(() => pictureOf(state), [state])
  // Карточка живёт до следующей команды: после неё всё могло поменяться.
  const [open, setOpen] = useState<{ subject: Subject; at: Picture } | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const subject = open?.at === picture ? open.subject : null

  const show = (next: Subject) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setOpen({ subject: next, at: picture })
  }
  const insert = (command: string) => {
    setOpen(null)
    useGit.getState().setDraft(command)
  }

  return (
    <Panel aria-label="История и файлы проекта" className="@container relative z-10 px-3 pt-2 pb-2.5">
      <p role="status" className="sr-only">
        {summary(picture)}
      </p>
      {picture.dots.length === 0 ? (
        <NoHistory picture={picture} busy={busy} onCommand={insert} />
      ) : (
        <div className="grid gap-x-3 @min-[560px]:grid-cols-[134px_minmax(0,1fr)]">
          <Owners picture={picture} onServer={() => show({ kind: 'server' })} />
          <History picture={picture} busy={busy} onSelect={show} onCommand={insert} />
        </div>
      )}
      <div className="relative mt-1">
        <Shelves picture={picture} busy={busy} onCommand={insert} onSelect={show} />
        {subject && (
          <Card
            picture={picture}
            subject={subject}
            now={state.now}
            busy={busy}
            onCommand={insert}
            onClose={() => {
              setOpen(null)
              opener.current?.focus({ preventScroll: true })
            }}
          />
        )}
      </div>
    </Panel>
  )
}
