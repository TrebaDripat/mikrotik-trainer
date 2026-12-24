import { useLayoutEffect, useRef } from 'react'
import { CircleCheck, X } from 'lucide-react'
import { LiveMap } from '@/core/live-map/LiveMap'
import type { RosVersion } from '@/core/router/types'
import { cx } from '@/shared/cx'
import { questInfo, QUESTS, type QuestId } from '@/shared/quests'
import { ticketInfo } from '@/shared/tickets'
import { Button, IconButton, Panel, Segmented } from '@/shared/ui'
import { useApp } from '@/store'
import { VERSION_DIFF, VERSION_DIFF_NOTES } from '../config/version-diff'
import { clickTarget } from '../engine/actions'
import { TicketList } from '../tickets/TicketList'
import { TicketDebrief, TicketView } from '../tickets/TicketView'
import { questDef } from '../engine/lookup'
import { CompareTable } from './CompareTable'
import { useTopWindow, WindowInfo } from './Explain'
import { useQuestNow } from './quest-now'
import { QuietButton } from './QuietButton'
import { QuestList } from './QuestList'
import { beginQuest, dismissFinish, dismissVersionDiff, leaveOffice, useCoach } from './state'
import { StepView } from './StepView'
import { Words } from './Words'

/** Переключатель стоит не на той версии: квест не пропал, но подсказывать в чужих окнах нельзя. */
function OtherVersion({ what, title, version, onLeave }: { what: 'Квест' | 'Заявка'; title: string; version: RosVersion; onLeave: () => void }) {
  const now = useApp((s) => s.version)
  return (
    <Panel aria-label={`${what} на паузе`} className="space-y-3 p-4">
      <h2 className="text-xl leading-tight font-semibold">
        {what} ждёт в RouterOS {version}
      </h2>
      <p className="text-[15px]">
        Начато в {version}: «{title}». Сейчас включена {now}, окна и кнопки здесь другие. Сделанное не пропало.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button look="primary" onClick={() => clickTarget('bar:version')}>
          Вернуть RouterOS {version}
        </Button>
        <QuietButton onClick={onLeave}>{what === 'Квест' ? 'Выйти из квеста' : 'Отложить заявку'}</QuietButton>
      </div>
    </Panel>
  )
}

/** Окно открыли из урока, а роутер ещё пустой: показываем готовый офис и честно об этом говорим. */
function ReadyOffice() {
  return (
    <Panel aria-label="Готовый офис" className="space-y-2 p-4">
      <p className="text-[15px]">
        <b className="font-semibold">Это готовый офис из урока:</b> всё уже настроено, смотри и щёлкай. Свой роутер с нуля начинается в квесте 1.
      </p>
      <Button size="sm" className="min-h-9" onClick={leaveOffice}>
        Вернуть пустой роутер
      </Button>
    </Panel>
  )
}

const TABS = [
  { value: 'quests', label: 'Квесты: научиться' },
  { value: 'tickets', label: 'Заявки: починить' },
] as const

/** Квесты, которые в v6 и v7 проходят совсем по-разному: предлагаем пройти и второй вариант. */
const TWO_WAYS: QuestId[] = ['wifi', 'vlan']

/**
 * Итог: что получилось, что запомнить и куда дальше. Живая схема встаёт между двумя панелями:
 * главное событие - пакет, который побежал сразу после квеста, и его видно без прокрутки на любом экране.
 */
function Finished({ id, version }: { id: QuestId; version: RosVersion }) {
  const { outro, compare } = questDef(id, version)
  const other = version === 'v6' ? 'v7' : 'v6'
  const next = QUESTS.find((quest) => quest.number === questInfo(id).number + 1)
  // После последнего квеста это главное предложение, до того - запасное.
  const otherWay = TWO_WAYS.includes(id) && (
    <Button look={next ? 'secondary' : 'primary'} onClick={() => beginQuest(id, other)}>
      Пройти то же в другой версии: {other}
    </Button>
  )
  return (
    <>
      <Panel aria-label="Квест пройден" className="order-1 px-4 py-3">
        <h2 className="text-xl leading-tight font-semibold">
          <span className="flex items-center gap-2 text-[15px] text-ok">
            <CircleCheck aria-hidden className="size-5" />
            Квест пройден в RouterOS {version}
          </span>
          {questInfo(id).title}
        </h2>
      </Panel>
      <Panel aria-label="Что запомнить" className="order-3 space-y-3 p-4">
        <ul className="list-disc space-y-1.5 pl-5 text-[15px] marker:text-ink-3">
          {outro.map((line) => (
            <li key={line}>
              <Words>{line}</Words>
            </li>
          ))}
        </ul>
        {compare && <p className="text-[15px]">Ниже таблица: где это в v6 и где в v7.</p>}
        {next && (
          <p className="text-sm text-ink-2">
            Дальше: <b className="font-semibold text-ink">{next.title}</b>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {next ? (
            <Button look="primary" onClick={() => beginQuest(next.id, version)}>
              Следующий квест
            </Button>
          ) : (
            otherWay
          )}
          <QuietButton onClick={dismissFinish}>К списку квестов</QuietButton>
          {next && otherWay}
        </div>
      </Panel>
    </>
  )
}

function VersionSummary({ version, className }: { version: RosVersion; className?: string }) {
  return (
    <Panel aria-labelledby="coach-version-diff" className={cx('space-y-2 p-4', className)}>
      <div className="flex items-center justify-between">
        <h2 id="coach-version-diff" className="text-[17px] font-semibold">
          Что изменилось
        </h2>
        <IconButton look="ghost" label="Скрыть сводку" onClick={dismissVersionDiff}>
          <X aria-hidden className="size-4.5 shrink-0" />
        </IconButton>
      </div>
      <CompareTable caption="Где искать одно и то же в RouterOS v6 и v7" rows={VERSION_DIFF} version={version} />
      {VERSION_DIFF_NOTES.map((note) => (
        <p key={note} className="text-sm">
          {note}
        </p>
      ))}
    </Panel>
  )
}

/** Правая колонка тренажёра: квесты, текущий шаг, пояснения полей и живая схема. Прокручивается сама. */
export function CoachPanel() {
  const version = useApp((s) => s.version)
  const active = useApp((s) => s.activeQuest)
  const last = useApp((s) => s.lastCompleted)
  const ticket = useApp((s) => s.activeTicket)
  const closed = useApp((s) => s.closedTicket)
  const leaveQuest = useApp((s) => s.leaveQuest)
  const leaveTicket = useApp((s) => s.leaveTicket)
  const tab = useCoach((s) => s.tab)
  const office = useCoach((s) => s.office)
  const seenFinish = useCoach((s) => s.seenFinish)
  const switched = useCoach((s) => s.seenVersion) !== version
  const now = useQuestNow()
  const finished = !active && !ticket && !closed && last !== seenFinish ? last : null
  const compare = finished && questDef(finished.id, finished.version).compare
  const free = !active && !finished && !ticket && !closed
  const top = useTopWindow()?.key

  // Главное в колонке всегда сверху. Сменился шаг, окно или версия - возвращаемся к нему, даже если ученик прокрутил вниз.
  const column = useRef<HTMLDivElement>(null)
  const subject = now ? now.progress.step.id : free ? top : (ticket?.id ?? 'result')
  useLayoutEffect(() => {
    if (column.current) column.current.scrollTop = 0
  }, [active?.id, subject, version])

  return (
    <div className="gap-3 max-[1099px]:grid min-[700px]:max-[1099px]:grid-cols-[minmax(0,1fr)_330px] min-[1100px]:flex min-[1100px]:h-full min-[1100px]:flex-col min-[1100px]:overflow-y-auto min-[1100px]:[scrollbar-width:thin] min-[1100px]:*:shrink-0">
      {/* На широком экране обёртки как будто нет: панели стоят в одной колонке со схемой. На узком она прокручивается сама, а схема стоит рядом. */}
      <div ref={column} className="max-[1099px]:grid min-[700px]:max-[1099px]:h-[372px] max-[699px]:max-h-[360px] max-[1099px]:content-start max-[1099px]:gap-3 max-[1099px]:overflow-y-auto max-[1099px]:[scrollbar-width:thin] min-[1100px]:contents min-[1100px]:*:shrink-0">
        {now && <StepView now={now} />}
        {active && !now && <OtherVersion what="Квест" title={questInfo(active.id).title} version={active.version} onLeave={leaveQuest} />}
        {finished && <Finished id={finished.id} version={finished.version} />}
        {ticket && (ticket.version === version ? <TicketView active={ticket} /> : <OtherVersion what="Заявка" title={ticketInfo(ticket.id).title} version={ticket.version} onLeave={leaveTicket} />)}
        {closed && <TicketDebrief id={closed.id} gaveUp={closed.gaveUp} />}
        {switched && !now && !ticket && <VersionSummary version={version} className={cx((finished || closed) && 'order-5')} />}
        {free && <Segmented label="Чем заняться" options={[...TABS]} value={tab} onChange={(value) => useCoach.setState({ tab: value })} className="self-start justify-self-start" />}
        {free && office && <ReadyOffice />}
        {free && top !== undefined && <WindowInfo />}
        {free && (
          <>
            {tab === 'quests' ? <QuestList /> : <TicketList />}
          </>
        )}
        {ticket && ticket.version === version && top !== undefined && <WindowInfo className="order-6" />}
        {compare && (
          <Panel className="order-4 p-4">
            <CompareTable caption="Где это в RouterOS v6 и где в v7" rows={compare} version={version} />
          </Panel>
        )}
      </div>
      {/* Схема стоит на своём месте при любой колонке: иначе она пропустит полёт пакета после квеста. */}
      <LiveMap className={cx('self-start', now && 'max-[699px]:hidden', (finished || closed) && 'order-2', ticket && 'order-1')} />
    </div>
  )
}
