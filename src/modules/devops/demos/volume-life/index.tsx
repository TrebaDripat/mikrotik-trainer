import { useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Box, Eye, HardDrive, Play, RefreshCw, RotateCcw, ShoppingCart, Trash2, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button } from '@/shared/ui'
import { command, order, remove, restart, run, seen, START, told, type State } from './logic'

/** Больше стольких заказов в рамке не показываем, иначе она вырастет на весь экран. */
const LIMIT = 6

/** Заказы - одни и те же бумажки: layoutId переносит их из контейнера туда, где они оказались. */
function Orders({ ids, lost = false }: { ids: number[]; lost?: boolean }) {
  const shown = ids.slice(-LIMIT)
  return (
    <ul className="flex flex-wrap items-center gap-1.5">
      {ids.length > LIMIT && <li className="text-[15px] text-ink-2">{ids.length - LIMIT} старых и</li>}
      {shown.map((id) => (
        <motion.li
          key={id}
          layoutId={`order-${id}`}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35 }}
          className={cx('rounded-md px-2 py-0.5 text-[15px] font-medium tabular-nums', lost ? 'bg-bad-soft text-bad line-through' : 'bg-guest-soft text-guest')}
        >
          № {id}
        </motion.li>
      ))}
    </ul>
  )
}

function Place({ Icon, title, note, here, children }: { Icon: LucideIcon; title: string; note: string; here: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className={cx('flex min-h-[148px] min-w-0 flex-col rounded-xl border-2 p-3 transition-colors duration-300', here ? 'border-ink-3 bg-paper' : 'border-dashed border-line')}>
      <h4 className={cx('flex items-center gap-2 font-semibold', !here && 'text-ink-3')}>
        <Icon aria-hidden className="size-5 shrink-0" strokeWidth={1.75} />
        {title}
      </h4>
      <p className="mt-0.5 mb-2 text-[15px] text-ink-2">{note}</p>
      <div className="flex-1">{children}</div>
    </section>
  )
}

/** Жизнь базы: ученик оформляет заказы, удаляет контейнер и запускает новый, с томом и без. */
export default function VolumeLife() {
  const [state, setState] = useState<State>(START)
  const { box, volume, lost } = state
  const typed = command(state)
  const orders = seen(state)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {box ? (
          <>
            <Button look="primary" onClick={() => setState(order(state))}>
              <ShoppingCart aria-hidden className="size-4" />
              Оформить заказ
            </Button>
            <Button onClick={() => setState(restart(state))}>
              <RefreshCw aria-hidden className="size-4" />
              Перезапустить
            </Button>
            <Button onClick={() => setState(remove(state))}>
              <Trash2 aria-hidden className="size-4" />
              Удалить контейнер
            </Button>
          </>
        ) : (
          <>
            <Button look="primary" onClick={() => setState(run(state, true))}>
              <Play aria-hidden className="size-4" />
              Запустить новый с томом
            </Button>
            <Button onClick={() => setState(run(state, false))}>
              <Play aria-hidden className="size-4" />
              Запустить без тома
            </Button>
          </>
        )}
        {state !== START && (
          <Button look="ghost" onClick={() => setState(START)}>
            <RotateCcw aria-hidden className="size-4" />
            Сначала
          </Button>
        )}
      </div>

      <p className="rounded-lg bg-ink px-4 py-2 font-mono text-[14px] leading-6 [overflow-wrap:anywhere] text-white">
        {typed === null ? <span className="text-steel">покупатель нажал «Оформить»</span> : <><span className="text-steel">$</span> {typed}</>}
      </p>

      <div className="grid min-[560px]:grid-cols-[minmax(0,1fr)_44px_minmax(0,1fr)]">
        <Place Icon={Box} title={box ? `Контейнер db, ${box.number}-й по счёту` : 'Контейнера нет'} note={box ? 'внутри программа из образа postgres:18' : 'база не отвечает'} here={box !== null}>
          {box && (
            // Новый контейнер встаёт на место старого, а не превращается в него.
            <motion.div key={box.number} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
              {box.inside.length > 0 ? <Orders ids={box.inside} /> : <p className="text-[15px] text-ink-3">{box.volume ? 'заказов внутри нет, они идут в том' : 'записей внутри пока нет'}</p>}
            </motion.div>
          )}
        </Place>
        <div aria-hidden className="grid h-7 place-items-center min-[560px]:h-auto">
          <motion.span initial={false} animate={{ opacity: box?.volume ? 1 : 0, scale: box?.volume ? 1 : 0.4 }} transition={{ duration: 0.25 }} className="h-full w-2 bg-guest min-[560px]:h-2 min-[560px]:w-full" />
        </div>
        <Place Icon={HardDrive} title="Том db-data" note={volume === null ? 'его ещё не заводили' : box?.volume ? 'подключён к базе' : 'лежит на сервере, никем не занят'} here={volume !== null}>
          {volume !== null && (volume.length > 0 ? <Orders ids={volume} /> : <p className="text-[15px] text-ink-3">пока пусто</p>)}
        </Place>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-sunken px-4 py-2.5 text-[15px] ring-1 ring-line ring-inset">
        <p className="flex items-center gap-2">
          <Eye aria-hidden className="size-4.5 shrink-0 text-ink-2" />
          <span>
            Марина открыла новые заказы: <b className={cx('font-semibold', !orders?.length && 'text-bad')}>{orders === null ? 'ошибка, базы нет' : orders.length === 0 ? 'пусто' : `видно ${orders.length}`}</b>
          </span>
        </p>
        {lost.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span>Потерялись:</span>
            <Orders ids={lost} lost />
          </div>
        )}
      </div>

      <p role="status" className="min-h-[3.2em] max-w-[68ch] text-[16px]">
        {told(state)}
      </p>
    </div>
  )
}
