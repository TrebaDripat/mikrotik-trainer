import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Database, EyeOff, RotateCcw, Server, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import { IconButton, Rich, Segmented, Tape } from '@/shared/ui'
import { advice, allowed, health, play, PROGRAMS, START, told, wayBack, without, type Column, type Health, type Move, type WayId, type World } from './logic'

const WAYS: { value: WayId; label: string }[] = [
  { value: 'rename', label: 'Одним махом' },
  { value: 'steps', label: 'По шагам' },
]
const COLUMNS: Column[] = ['comment', 'note']
/** Старые заказы уходят вверх: на экране хватает последних. */
const SHOWN = 4

const LOOK: Record<Health['state'], { icon: typeof Check; className: string }> = {
  fine: { icon: Check, className: 'text-ok' },
  blind: { icon: EyeOff, className: 'text-guest' },
  broken: { icon: X, className: 'text-bad' },
}

/** Работающей версии - настоящее время, остальным - будущее. */
function verdict(state: Health, live: boolean): string {
  if (state.state === 'fine') return live ? 'работает' : 'заработает'
  if (state.state === 'broken') return live ? 'падает' : 'упадёт'
  return `не видит ${state.lost}`
}

function Versions({ world }: { world: World }) {
  return (
    <section aria-label="Версии программы" className="min-w-0">
      <h4 className="flex items-center gap-2 font-semibold">
        <Server aria-hidden className="size-4.5 text-lan" />
        Программа api
      </h4>
      <table className="mt-1.5 w-full border-collapse text-left text-[14px]">
        <thead className="text-ink-2">
          <tr>
            {['Версия', 'Читает', 'Пишет', 'С этой базой'].map((title) => (
              <th key={title} scope="col" className="py-1 pr-2 font-medium">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PROGRAMS[world.way].map((program, index) => {
            const live = index === world.live
            const state = health(program, world)
            const { icon: Icon, className } = LOOK[state.state]
            const name = (column: Column) => (
              <span key={column} className={cx('block', !world.columns.includes(column) && 'text-bad line-through')}>
                {column}
              </span>
            )
            return (
              <tr key={program.version} className={cx('border-t border-line align-top', live && 'bg-sunken')}>
                <th scope="row" className="py-1.5 pr-2 font-mono font-semibold">
                  {program.version}
                  {live && (
                    <span className="mt-0.5 block font-sans">
                      <Tape className="px-1.5 py-0 text-[13px]">сейчас</Tape>
                    </span>
                  )}
                </th>
                <td className="py-1.5 pr-2 font-mono">{name(program.reads)}</td>
                <td className="py-1.5 pr-2 font-mono">{program.writes.map(name)}</td>
                <td className={cx('py-1.5 font-medium', className)}>
                  <span className="flex gap-1">
                    <Icon aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={2.5} />
                    {verdict(state, live)}
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

/** fresh - последний заказ пришёл после хода ученика: он подсвечен, остальные стоят спокойно. */
function Orders({ world, fresh }: { world: World; fresh: boolean }) {
  const gone: Record<Column, string> = { comment: world.way === 'rename' ? 'переименована' : 'удалена', note: 'ещё нет' }
  return (
    <section aria-label="Таблица orders в базе" className="min-w-0">
      <h4 className="flex items-center gap-2 font-semibold">
        <Database aria-hidden className="size-4.5 text-guest" />
        Таблица orders в базе
      </h4>
      <table className="mt-1.5 w-full table-fixed border-collapse text-left text-[14px]">
        <thead>
          <tr>
            <th scope="col" className="w-13 py-1 pr-2 font-mono font-medium text-ink-2">
              id
            </th>
            {COLUMNS.map((column) => {
              const here = world.columns.includes(column)
              return (
                <th key={column} scope="col" className={cx('py-1 pr-2 font-mono', here ? 'font-semibold' : 'font-medium text-ink-3')}>
                  <span className={here ? undefined : 'line-through'}>{column}</span>
                  {!here && <span className="block font-sans text-[13px] font-normal">{gone[column]}</span>}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {world.orders.slice(-SHOWN).map((order, index, shown) => (
            <motion.tr key={order.id} initial={fresh && index === shown.length - 1 ? { backgroundColor: 'rgb(255 236 214)' } : false} animate={{ backgroundColor: 'rgb(255 255 255)' }} transition={{ duration: 0.7 }} className="border-t border-line align-top">
              <td className="py-1.5 pr-2 font-mono text-ink-2">{order.id}</td>
              {COLUMNS.map((column) => (
                <td key={column} className="py-1.5 pr-2 leading-snug">
                  {world.columns.includes(column) && (order[column] ?? <span className="text-ink-3">пусто</span>)}
                </td>
              ))}
            </motion.tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** Можно ли сейчас вернуть прошлую версию: главный вопрос картинки, поэтому отдельной строкой. */
function Back({ world }: { world: World }) {
  const back = wayBack(world)
  if (!back) return <p className="text-ink-2">Откатываться не с чего: это самая старая версия.</p>
  const { icon: Icon, className } = LOOK[back.health.state]
  const text = back.health.state === 'fine' ? 'можно' : back.health.state === 'blind' ? `можно, но ${without(back.health.lost)} не будет примечания` : 'нельзя, она упадёт'
  return (
    <p className="flex gap-2">
      <Icon aria-hidden className={cx('mt-1 size-4.5 shrink-0', className)} strokeWidth={2.5} />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span>
          Вернуться на <b className="font-semibold">{back.version}</b>: <b className={cx('font-semibold', className)}>{text}</b>
        </span>
        {back.health.state === 'broken' && <span className="font-mono text-[14px] [overflow-wrap:anywhere] text-ink-2">{back.health.error}</span>}
      </span>
    </p>
  )
}

/** Песочница миграции: ученик меняет базу и программу в любом порядке и видит, кто от этого упал. */
export default function ExpandContract() {
  const [{ world, last }, setState] = useState<{ world: World; last: Move | null }>({ world: START.rename, last: null })
  const can = allowed(world)
  const next = advice(world)
  const versions = PROGRAMS[world.way]
  const groups: { title: string; moves: { move: Move; label: string }[] }[] = [
    ...(world.way === 'steps'
      ? [
          {
            title: 'База',
            moves: [
              { move: 'add' as const, label: 'Добавить note' },
              { move: 'fill' as const, label: 'Перенести старые строки' },
              { move: 'drop' as const, label: 'Удалить comment' },
            ],
          },
        ]
      : []),
    {
      title: 'Программа',
      moves: [
        { move: 'deploy', label: `Выкатить ${versions[world.live + 1]?.version ?? 'новую'}` },
        { move: 'rollback', label: `Откатить${world.live > 0 ? ` на ${versions[world.live - 1]!.version}` : ''}` },
      ],
    },
  ]

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Как менять базу" options={WAYS} value={world.way} onChange={(way) => setState({ world: START[way], last: null })} />
        <IconButton look="ghost" label="Сначала" disabled={last === null} onClick={() => setState({ world: START[world.way], last: null })}>
          <RotateCcw aria-hidden className="size-4" />
        </IconButton>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {groups.map(({ title, moves }) => (
          <div key={title} role="group" aria-label={title} className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[15px] text-ink-2">{title}:</span>
            {moves.map(({ move, label }) => (
              <button
                key={move}
                type="button"
                disabled={!can.includes(move)}
                onClick={() => setState({ world: play(world, move), last: move })}
                className={cx(
                  'min-h-9 rounded-lg border px-3 text-[15px] font-medium transition-colors duration-150 disabled:border-line disabled:bg-sunken disabled:text-ink-3',
                  move === next ? 'border-tape bg-tape hover:border-ink' : 'border-line bg-paper hover:border-ink-3 hover:bg-sunken',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        ))}
      </div>

      <div role="status" className="min-h-[7.6em] max-w-[76ch] space-y-1 text-[16px] min-[720px]:min-h-[4.8em]">
        <p>
          <Rich text={told(world, last)} />
        </p>
        <Back world={world} />
      </div>

      <div className="grid gap-x-8 gap-y-4 min-[720px]:grid-cols-2">
        <Versions world={world} />
        <Orders world={world} fresh={last !== null} />
      </div>
    </div>
  )
}
