import { Search } from 'lucide-react'
import type { RosVersion } from '@/core/router/types'
import { cx } from '@/shared/cx'
import { Button, Panel, Segmented } from '@/shared/ui'
import { MOVE_GROUPS } from '../data/moves'
import type { MoveRow, Place, WinboxRow } from '../data/types'
import { findRows, type Found } from '../logic/find'
import { patchCheatsheet, useCheatsheet, type Filter } from '../store'
import { openInTrainer } from '../trainer'
import { MenuPath } from './MenuPath'
import { Rich } from './Rich'

const FILTERS: { value: Filter; label: string }[] = [{ value: 'all', label: 'Всё' }, ...MOVE_GROUPS.map((group) => ({ value: group.id, label: group.title })), { value: 'winbox', label: 'WinBox 3 и 4' }]

/** На узком экране ячейка становится строкой блока, поэтому заголовок колонки повторяется внутри. */
const cell = 'px-4 py-2.5 align-top max-lg:block max-lg:px-0 max-lg:py-1'
const Label = ({ children }: { children: string }) => <span className="mr-2 text-ink-3 lg:hidden">{children}</span>
const head = 'bg-paper px-4 py-2.5 text-left text-sm font-medium text-ink-2 shadow-[0_1px_0_var(--color-line)] lg:sticky lg:top-0 lg:z-10'

function PlaceText({ place, other }: { place: Place; other?: Place }) {
  return (
    <>
      {place.path.length > 0 && <MenuPath path={place.path} other={other && other.path.length > 0 ? other.path : undefined} />}
      {place.detail && (
        <span className={cx('text-ink-2', place.path.length > 0 && 'block max-lg:inline max-lg:before:content-["_—_"]')}>
          <Rich text={place.detail} />
        </span>
      )}
    </>
  )
}

function OpenButton({ place, version, task }: { place: Place; version?: RosVersion; task: string }) {
  const { open } = place
  if (!open) return null
  const label = version ?? 'Открыть'
  return (
    <Button size="sm" className="min-h-9" aria-label={`${label}: ${task}, ${place.path.join(' > ')} в тренажёре`} onClick={() => openInTrainer(open, version)}>
      {label}
    </Button>
  )
}

function MoveTableRow({ row }: { row: MoveRow }) {
  const places = 'both' in row ? [row.both] : [row.v6, row.v7]
  const canOpen = places.some((place) => place.open)
  return (
    <tr className="border-t border-line max-lg:block max-lg:px-4 max-lg:py-3">
      <th scope="row" className={cx(cell, 'text-left font-semibold')}>
        <Rich text={row.task} />
      </th>
      {'both' in row ? (
        <>
          <td className={cell}>
            <Label>v6 и v7</Label>
            <PlaceText place={row.both} />
          </td>
          <td className={cx(cell, 'text-ink-2 max-lg:hidden')}>там же</td>
        </>
      ) : (
        <>
          <td className={cell}>
            <Label>v6</Label>
            <PlaceText place={row.v6} other={row.v7} />
          </td>
          <td className={cell}>
            <Label>v7</Label>
            <PlaceText place={row.v7} other={row.v6} />
          </td>
        </>
      )}
      <td className={cx(cell, 'text-ink-2', !row.note && 'max-lg:hidden')}>{row.note && <Rich text={row.note} />}</td>
      <td className={cx(cell, !canOpen && 'max-lg:hidden')}>
        {canOpen && (
          <span className="flex flex-wrap items-center gap-1.5">
            <Label>Открыть в тренажёре</Label>
            {'both' in row ? (
              <OpenButton place={row.both} task={row.task} />
            ) : (
              <>
                <OpenButton place={row.v6} version="v6" task={row.task} />
                <OpenButton place={row.v7} version="v7" task={row.task} />
              </>
            )}
          </span>
        )}
      </td>
    </tr>
  )
}

function MovesTable({ groups }: { groups: Found['groups'] }) {
  return (
    <Panel>
      <table className="w-full text-[15px] leading-snug max-lg:block">
        <caption className="sr-only">Где что лежит в RouterOS v6 и v7</caption>
        <thead className="max-lg:sr-only">
          <tr>
            <th scope="col" className={cx(head, 'w-[17%] rounded-tl-xl')}>
              Что ищешь
            </th>
            <th scope="col" className={cx(head, 'w-[24%]')}>
              RouterOS v6
            </th>
            <th scope="col" className={cx(head, 'w-[21%]')}>
              RouterOS v7
            </th>
            <th scope="col" className={head}>
              На заметку
            </th>
            <th scope="col" className={cx(head, 'w-34 rounded-tr-xl')}>
              Открыть в тренажёре
            </th>
          </tr>
        </thead>
        {groups.map(({ group, rows }) => (
          <tbody key={group.id} className="max-lg:block">
            <tr className="border-t border-line bg-sunken max-lg:block">
              <th scope="rowgroup" colSpan={5} className="px-4 py-2 text-left text-[15px] font-semibold max-lg:block">
                {group.title}
              </th>
            </tr>
            {rows.map((row) => (
              <MoveTableRow key={row.id} row={row} />
            ))}
          </tbody>
        ))}
      </table>
    </Panel>
  )
}

function WinboxTable({ rows }: { rows: WinboxRow[] }) {
  return (
    <section aria-labelledby="cheatsheet-winbox">
      <h3 id="cheatsheet-winbox" className="text-xl font-semibold">
        WinBox 3 и WinBox 4
      </h3>
      <p className="mt-1 mb-3 max-w-[68ch] text-[15px] text-ink-2">Это разные программы для одного и того же роутера. Дороги в меню одинаковые, поменялись кнопки и сами окна.</p>
      <Panel>
        <table className="w-full text-[15px] leading-snug max-lg:block">
          <thead className="max-lg:sr-only">
            <tr>
              <th scope="col" className={cx(head, 'w-[28%] rounded-tl-xl')}>
                Что ищешь
              </th>
              <th scope="col" className={cx(head, 'w-[36%]')}>
                WinBox 3
              </th>
              <th scope="col" className={cx(head, 'rounded-tr-xl')}>
                WinBox 4
              </th>
            </tr>
          </thead>
          <tbody className="max-lg:block">
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-line max-lg:block max-lg:px-4 max-lg:py-3 max-lg:first:border-t-0">
                <th scope="row" className={cx(cell, 'text-left font-semibold')}>
                  <Rich text={row.task} />
                </th>
                <td className={cx(cell, 'text-ink-2')}>
                  <Label>WinBox 3</Label>
                  <Rich text={row.v3} />
                </td>
                <td className={cx(cell, 'text-ink-2')}>
                  <Label>WinBox 4</Label>
                  <Rich text={row.v4} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </section>
  )
}

function NothingFound({ query, filter }: { query: string; filter: Filter }) {
  const elsewhere = filter === 'all' ? 0 : findRows(query, 'all').total
  return (
    <Panel className="px-5 py-6">
      <p className="text-[17px] font-semibold">По запросу «{query.trim()}» {elsewhere > 0 ? 'в этой группе ничего нет' : 'ничего нет'}</p>
      <p className="mt-1 max-w-[60ch] text-[15px] text-ink-2">
        {elsewhere > 0 ? 'Зато нашлось в других группах.' : 'Попробуй одно слово: «пароль», «маршрут» или название из меню, например Wireless.'}
      </p>
      <Button className="mt-4" onClick={() => patchCheatsheet(elsewhere > 0 ? { filter: 'all' } : { query: '', filter: 'all' })}>
        {elsewhere > 0 ? 'Искать во всех группах' : 'Очистить поиск'}
      </Button>
    </Panel>
  )
}

/** «Куда переехали кнопки»: таблицы v6 -> v7 и WinBox 3 -> 4 с общим поиском. */
export function MovesSection() {
  const query = useCheatsheet((s) => s.query)
  const filter = useCheatsheet((s) => s.filter)
  const found = findRows(query, filter)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative w-full sm:w-80">
          <span className="sr-only">Поиск по таблицам</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
          <input
            type="search"
            value={query}
            onChange={(event) => patchCheatsheet({ query: event.target.value })}
            placeholder="Пароль, маршрут, Wireless"
            className="h-11 w-full rounded-lg border border-line bg-paper pr-3 pl-9 text-[15px] placeholder:text-ink-3 hover:border-ink-3"
          />
        </label>
        <Segmented label="Какие строки показать" options={FILTERS} value={filter} onChange={(value) => patchCheatsheet({ filter: value })} />
        <p role="status" className="text-sm text-ink-2">
          {query.trim() !== '' && `Нашлось строк: ${found.total}`}
        </p>
      </div>
      {found.total === 0 && <NothingFound query={query} filter={filter} />}
      {found.groups.length > 0 && <MovesTable groups={found.groups} />}
      {found.winbox.length > 0 && <WinboxTable rows={found.winbox} />}
    </div>
  )
}
