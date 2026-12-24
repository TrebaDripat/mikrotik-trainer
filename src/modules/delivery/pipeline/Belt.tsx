import { motion } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, LoaderCircle, Users, X } from 'lucide-react'
import { cx } from '@/shared/cx'
import type { ChangeId } from './changes'
import { duration, harmful, STAGES, travel, type Line, type Spot, type StageId } from './logic'
import { STAGE_ICON } from './icons'
import { Token } from './Token'

/** off - выключен, idle - ждёт, busy - правка здесь, ok - пропустил, stop - остановил. */
export type Lamp = 'off' | 'idle' | 'busy' | 'ok' | 'stop'

const LAMP: Record<Lamp, string> = {
  off: 'border-dashed border-steel bg-paper text-ink-3',
  idle: 'border-line bg-sunken text-ink-2',
  busy: 'border-ink bg-tape text-ink',
  ok: 'border-ok bg-ok-soft text-ok',
  stop: 'border-bad bg-bad text-white',
}
const LAMP_WORD: Record<Lamp, string> = { off: 'выключен', idle: 'ждёт', busy: 'правка здесь', ok: 'пропустил', stop: 'остановил' }

interface BeltProps {
  line: Line
  /** Этап, о котором сейчас речь: его журнал и его кусок файла показаны ниже. */
  stage: StageId
  chosen: ChangeId
  spots: { id: ChangeId; spot: Spot }[]
  lampOf: (id: StageId) => Lamp
  onChoose: (id: ChangeId) => void
  onStage: (id: StageId) => void
  onToggle: (id: StageId) => void
  onMove: (id: StageId, by: -1 | 1) => void
}

/** Лента: этапы как ворота над конвейером. На узком экране та же лента идёт сверху вниз. */
export function Belt({ line, stage, chosen, spots, lampOf, onChoose, onStage, onToggle, onMove }: BeltProps) {
  const good = travel(line, 'mug')
  const stuck = good.end === 'no-image' ? good.path.at(-1) : null
  const last = line.order.length - 2
  const shop = spots.filter(({ spot }) => spot.at === 'shop')
  return (
    <ol aria-label="Этапы по порядку" className="grid min-[900px]:grid-cols-[repeat(8,minmax(0,1fr))_minmax(0,1.55fr)] min-[900px]:grid-rows-[auto_auto_auto_44px_minmax(40px,auto)]">
      {line.order.map((id, at) => {
        const { name, seconds } = STAGES[id]
        const lamp = lampOf(id)
        const Icon = lamp === 'ok' ? Check : lamp === 'stop' ? X : lamp === 'busy' ? LoaderCircle : STAGE_ICON[id]
        const here = (place: 'belt' | 'bin') => spots.filter(({ spot }) => spot.at === place && spot.stage === id)
        const moves = (by: -1 | 1) => (
          <button
            type="button"
            aria-label={by < 0 ? `«${name}»: раньше` : `«${name}»: позже`}
            title={by < 0 ? 'Раньше' : 'Позже'}
            disabled={by < 0 ? at === 0 : at === last}
            onClick={() => onMove(id, by)}
            className="grid h-9 w-5.5 place-items-center rounded-md text-ink-2 transition-colors duration-150 hover:bg-ink/8 hover:text-ink disabled:invisible max-[899px]:w-9"
          >
            {by < 0 ? <ChevronLeft aria-hidden className="size-4.5 max-[899px]:rotate-90" /> : <ChevronRight aria-hidden className="size-4.5 max-[899px]:rotate-90" />}
          </button>
        )
        return (
          <motion.li
            key={id}
            layout="position"
            layoutDependency={line.order}
            transition={{ duration: 0.25 }}
            className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-2.5 min-[900px]:row-span-5 min-[900px]:grid-cols-1 min-[900px]:grid-rows-subgrid min-[900px]:justify-items-center"
          >
            <button type="button" aria-pressed={id === stage} onClick={() => onStage(id)} className="group col-start-2 row-start-1 flex min-h-13 items-center gap-2.5 rounded-lg text-left max-[899px]:py-1 min-[900px]:col-start-1 min-[900px]:row-span-2 min-[900px]:grid min-[900px]:grid-rows-subgrid min-[900px]:justify-items-center min-[900px]:gap-1 min-[900px]:text-center">
              <span className={cx('grid size-9.5 shrink-0 place-items-center rounded-lg border-2 transition-colors duration-200', LAMP[lamp])}>
                <Icon aria-hidden className={cx('size-5', lamp === 'busy' && 'animate-spin motion-reduce:animate-none')} strokeWidth={lamp === 'ok' || lamp === 'stop' ? 2.6 : 1.9} />
              </span>
              <span className="self-start text-[14px] leading-[1.35] max-[899px]:self-center">
                <span className={cx('box-decoration-clone rounded-xs px-1 font-medium', id === stage ? 'bg-tape' : 'group-hover:bg-ink/8', lamp === 'off' && 'text-ink-2')}>{name}</span>
                <span className="sr-only">, {LAMP_WORD[lamp]}</span>
                <span className={cx('block px-1 text-[13px] leading-[1.4] tabular-nums', id === stuck ? 'font-medium text-bad' : 'text-ink-2')}>{id === stuck ? 'образа нет' : duration(seconds)}</span>
              </span>
            </button>

            <div className="col-start-3 row-start-1 flex items-center min-[900px]:col-start-1 min-[900px]:row-start-3">
              {id === 'prod' ? (
                <span className="px-1 text-[13px] text-ink-3 max-[899px]:pr-3">всегда есть</span>
              ) : (
                <>
                  {moves(-1)}
                  <button type="button" role="switch" aria-checked={line.on[id]} aria-label={`Этап «${name}»`} onClick={() => onToggle(id)} className="grid h-9 w-11 place-items-center rounded-lg hover:bg-ink/8">
                    <span className={cx('flex h-5.5 w-9.5 items-center rounded-full border-2 px-0.5 transition-colors duration-150', line.on[id] ? 'justify-end border-ink bg-ink' : 'justify-start border-ink-3 bg-paper')}>
                      <motion.span layout transition={{ duration: 0.15 }} className={cx('size-3.5 rounded-full', line.on[id] ? 'bg-white' : 'bg-ink-3')} />
                    </span>
                  </button>
                  {moves(1)}
                </>
              )}
            </div>

            {/* Лишний пиксель перекрывает щель между соседними кусками ленты: ширина колонок дробная. */}
            <div className={cx('col-start-1 row-span-2 row-start-1 -mb-px flex items-center justify-center gap-0.5 self-stretch bg-ink min-[900px]:row-span-1 min-[900px]:row-start-4 min-[900px]:mb-0 min-[900px]:w-[calc(100%+1px)] min-[900px]:justify-self-start', at === 0 && 'max-[899px]:rounded-t-lg min-[900px]:rounded-l-lg')}>
              {here('belt').map((item) => (
                <Token key={item.id} id={item.id} chosen={item.id === chosen} onChoose={onChoose} />
              ))}
            </div>
            <div className="col-start-2 row-start-2 flex flex-wrap gap-2 pb-2 pl-1 empty:hidden min-[900px]:col-start-1 min-[900px]:row-start-5 min-[900px]:justify-center min-[900px]:p-1 min-[900px]:pt-1.5">
              {here('bin').map((item) => (
                <Token key={item.id} id={item.id} chosen={item.id === chosen} mark="caught" onChoose={onChoose} />
              ))}
            </div>
          </motion.li>
        )
      })}

      <li className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-x-2.5 min-[900px]:row-span-5 min-[900px]:grid-cols-1 min-[900px]:grid-rows-subgrid">
        <p className="col-start-2 row-start-1 flex min-h-13 items-center gap-2.5 min-[900px]:col-start-1 min-[900px]:row-span-2 min-[900px]:grid min-[900px]:grid-rows-subgrid min-[900px]:justify-items-center min-[900px]:gap-1">
          <span className="grid size-9.5 shrink-0 place-items-center rounded-full bg-wan-soft text-wan">
            <Users aria-hidden className="size-5" />
          </span>
          <span className="self-start text-[14px] leading-[1.35] font-medium max-[899px]:self-center">Покупатели</span>
        </p>
        <span aria-hidden className="col-start-1 row-span-2 row-start-1 self-stretch rounded-b-lg bg-ink min-[900px]:hidden" />
        <div className="col-start-2 row-start-2 flex min-h-10 flex-wrap content-center gap-2.5 rounded-lg bg-wan-soft p-1.5 max-[899px]:mb-1 min-[900px]:col-start-1 min-[900px]:row-span-3 min-[900px]:row-start-3 min-[900px]:justify-center min-[900px]:rounded-l-none">
          {shop.length === 0 && <span className="px-1 text-[13px] text-ink-2">сюда ещё ничего не доехало</span>}
          {shop.map(({ id }) => (
            <Token key={id} id={id} chosen={id === chosen} mark={harmful(travel(line, id)) ? 'bad' : 'ok'} seat={shop.length} onChoose={onChoose} />
          ))}
        </div>
      </li>
    </ol>
  )
}
