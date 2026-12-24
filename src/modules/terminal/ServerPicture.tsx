import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { CircleCheck, CircleX, Cog, ConciergeBell, Database, DoorOpen, Send, UserRound, type LucideIcon } from 'lucide-react'
import { SHOP, type Machine } from '@/core/shell'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { Button, Panel, Segmented } from '@/shared/ui'
import { useTerminal } from './bench'
import { cardOf } from './details'
import { BoxView, Parcel, Part, TankView, Wire } from './marks'
import { PartCard } from './PartCard'
import { ASKS, goShopping, viewOf, type AskId, type Got, type HostPart, type PartId, type Stop } from './scene'

const LOOK: Record<HostPart, { name: string; icon: LucideIcon; tone: string }> = {
  nginx: { name: 'nginx', icon: ConciergeBell, tone: 'text-office' },
  api: { name: 'api', icon: Cog, tone: 'text-lan' },
  db: { name: 'База', icon: Database, tone: 'text-guest' },
}

/** Поход покупателя, начатый кнопкой. Живёт, пока сервер и просьба не поменялись. */
interface Trip {
  state: Machine
  ask: AskId
  stops: Stop[]
  at: number
  got: Got
}

/** Живая картинка сервера: по каким дверям идёт покупатель, где его остановили и что он увидел. */
export function ServerPicture() {
  const state = useTerminal((s) => s.state)
  const busy = useTerminal((s) => s.editor !== null)
  const active = useTerminal((s) => s.active)
  // Во время поломки картинка молчит о том, что внутри: искать причину - дело ученика.
  const hidden = active !== null && useTerminal.def(active.id)?.kind === 'fix'
  const [ask, setAsk] = useState<AskId>('catalog')
  const [open, setOpen] = useState<PartId | null>(null)
  const [last, setTrip] = useState<Trip | null>(null)
  const view = useMemo(() => viewOf(state, ask, hidden), [state, ask, hidden])

  const trip = last?.state === state && last.ask === ask ? last : null
  const end = trip ? trip.stops.length - 1 : 0
  const flying = trip !== null && trip.at < end
  // Сервер задыхается - и посылка ползёт.
  const pace = view.wait >= 1 ? 700 : 380
  useEffect(() => {
    if (!flying) return
    const timer = setTimeout(() => setTrip((now) => now && { ...now, at: now.at + 1 }), pace)
    return () => clearTimeout(timer)
  }, [flying, trip, pace])

  const visitShop = () => {
    const { got, stops } = view
    // Запрос настоящий: он оставит строку в журнале, а заказ попадёт в базу.
    useTerminal.getState().act((m) => goShopping(m, ask).m)
    setTrip({ state: useTerminal.getState().state, ask, stops, at: 0, got })
  }

  const here = trip ? trip.stops[trip.at]! : 'client'
  const { stops, boxes, wait } = view
  const stop = stops.at(-1)!
  const wire = (to: Stop) => (stop === to ? 'cut' : stops.includes(to) && !hidden ? 'used' : 'idle')
  const got = trip?.got ?? view.got
  const Verdict = got.ok ? CircleCheck : CircleX
  const parcel = (at: Stop) => here === at && <Parcel mood={flying || !trip ? 'moving' : here !== 'client' ? 'stuck' : got.ok ? 'back' : 'stuck'} place={at === 'client' ? 'after' : at.startsWith('box:') ? 'corner' : 'before'} seconds={pace / 1000 - 0.02} />

  const spot = (id: PartId, content: ReactNode, side: 'left' | 'right' = 'left', className?: string) => (
    <Spot
      key={id}
      open={open === id}
      onToggle={() => setOpen(open === id ? null : id)}
      onClose={() => setOpen(null)}
      card={(cardId) => (
        <PartCard
          id={cardId}
          card={cardOf(state, id, hidden)}
          busy={busy}
          onInsert={(command) => {
            setOpen(null)
            useTerminal.getState().setDraft(command)
          }}
          className={cx('@min-[580px]:absolute @min-[580px]:top-full @min-[580px]:z-20 @min-[580px]:mt-1.5 @min-[580px]:w-100', side === 'left' ? '@min-[580px]:left-0' : '@min-[580px]:right-0')}
        />
      )}
      parcel={parcel(id as Stop)}
      className={className}
    >
      {content}
    </Spot>
  )

  return (
    <Panel aria-label="Сервер магазина" className="@container relative z-10 px-3 py-2">
      <div className="flex flex-col @min-[580px]:flex-row @min-[580px]:items-center">
        {spot('client', <Part name="Покупатель" icon={UserRound} tone="text-wan" seen={{ lamp: view.got.ok ? 'ok' : 'bad', word: view.got.code ? `видит ${view.got.code}` : 'видит отказ', facts: [] }} />)}
        <Wire kind={hidden ? 'idle' : 'used'} />
        {spot('door', <Part name="Дверь" icon={DoorOpen} tone="text-ink" seen={view.door} />)}
        <Wire kind={hidden || stop === 'door' ? 'idle' : 'used'} />
        <div className={cx('relative mt-2 flex min-w-0 flex-col gap-2 rounded-xl border-2 border-ink/20 bg-sunken @min-[580px]:flex-[20] @min-[820px]:flex-row @min-[820px]:items-center', boxes ? 'p-[3px]' : 'p-1 pt-2.5')}>
          <span className="absolute -top-2.5 left-3 z-10 rounded-sm bg-paper px-1.5 font-mono text-[13px] leading-5 text-ink-2">
            сервер {state.host}, {SHOP.server.ip}
          </span>
          <div className="flex min-w-0 flex-1 flex-col @min-[580px]:flex-row @min-[580px]:items-center">
            {view.parts.map(({ id, seen }, index) => (
              <Piece key={id} wire={index > 0 && <Wire kind={wire(id)} />}>
                {spot(id, <Part {...LOOK[id]} seen={seen} />)}
              </Piece>
            ))}
            {boxes && (
              <Piece wire={view.parts.length > 0 && <Wire kind={stops.some((item) => item.startsWith('box:')) ? 'used' : wire('docker')} />}>
                <div className="relative min-w-0 rounded-lg border border-dashed border-ink/40 px-0.5 pt-1.5 @min-[580px]:flex-[8]">
                  <span className="absolute -top-2.5 left-58 bg-sunken px-1.5 text-[13px] leading-5 text-ink-2">Docker</span>
                  {boxes.length > 0 ? parcel('docker') : spot('docker', <span className="block py-2 text-[14px] text-ink-2">Пусто: ни одного контейнера</span>, 'left', 'w-full')}
                  <div className={cx('grid @min-[580px]:max-h-36', boxes.length > 1 && '@min-[480px]:grid-cols-2')}>{boxes.map((box, index) => spot(box.id, <BoxView box={box} />, index % 2 === 1 ? 'right' : 'left', 'w-full p-0.5!'))}</div>
                </div>
              </Piece>
            )}
          </div>
          <div className={cx('grid shrink-0 grid-cols-3 gap-1', boxes ? '@min-[820px]:w-25 @min-[820px]:grid-cols-1 @min-[820px]:gap-0' : hidden ? '@min-[820px]:w-46' : '@min-[820px]:w-58')}>
            {view.tanks.map((tank) => spot(tank.id, <TankView tank={tank} lying={boxes !== null} />, 'right', 'w-full min-h-9 px-1.5!'))}
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented label="Что просит покупатель" options={[...ASKS]} value={ask} onChange={setAsk} className="p-0.5!" />
        <Button onClick={visitShop} disabled={flying}>
          <Send aria-hidden className="size-4" />
          Зайти в магазин
        </Button>
        <p role="status" className="min-w-0 flex-1 basis-64 text-[15px] leading-snug">
          {flying ? (
            <span className="text-ink-2">Запрос в пути…</span>
          ) : (
            <>
              <Verdict aria-hidden className={cx('mr-1 inline size-4.5 align-[-0.22em]', got.ok ? 'text-ok' : 'text-bad')} />
              {trip ? 'Покупатель получил: ' : 'Покупатель видит: '}
              <b className={cx('font-semibold', got.ok ? 'text-ok' : 'text-bad')}>{got.text}</b>.{wait >= 1 && ` Ждать пришлось ${Math.round(wait)} ${plural(Math.round(wait), 'секунду', 'секунды', 'секунд')}.`}
              {view.why && <span className="text-ink-2"> Причина: {view.why}.</span>}
            </>
          )}
        </p>
      </div>
    </Panel>
  )
}

/** Часть и провод к ней: на широком экране в строку, на телефоне друг под другом. */
const Piece = ({ wire, children }: { wire: ReactNode; children: ReactNode }) => (
  <>
    {wire}
    {children}
  </>
)

/** Место на картинке: щелчок открывает карточку под ним. Закрывают её Esc, щелчок мимо или второй щелчок. */
function Spot({ open, onToggle, onClose, card, parcel, className, children }: { open: boolean; onToggle: () => void; onClose: () => void; card: (id: string) => ReactNode; parcel: ReactNode; className?: string; children: ReactNode }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !box.current?.contains(event.target)) close.current()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      close.current()
      button.current?.focus()
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={box} className={cx('relative min-w-0 shrink-0', className?.includes('w-full') && 'w-full')}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title="Где это живёт на сервере"
        onClick={onToggle}
        className={cx('block w-full rounded-lg px-2 py-1 text-left transition-colors duration-150 hover:bg-ink/8 aria-expanded:bg-ink/10', className)}
      >
        {children}
      </button>
      {parcel}
      {open && card(id)}
    </div>
  )
}
