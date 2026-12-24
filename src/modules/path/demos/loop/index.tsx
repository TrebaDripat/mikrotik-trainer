import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Cctv, Megaphone, Monitor, Network, Pause, Printer, X, type LucideIcon } from 'lucide-react'
import { cx } from '@/shared/cx'
import { Button, Segmented } from '@/shared/ui'
import { openLinks, shout, step, type Air, type Cables, type LinkId } from './logic'

/** Один шаг на экране, мс. В настоящей сети круг короче тысячной доли секунды. */
const TICK = 600
const SILENCE: Air = { copies: [], heard: 0 }

function told(cables: Cables, storm: boolean, shouted: boolean): string {
  const open = openLinks(cables)
  if (open.length === 0) return 'Между свитчами нет ни одного рабочего кабеля: правая половина офиса отрезана.'
  if (open.length === 2)
    return storm
      ? 'Это шторм. Копии бегают по кругу и на каждом круге снова будят все компьютеры. Сами они не исчезнут: вынь кабель или включи RSTP.'
      : 'Петля уже есть, но пока тихо. Хватит одного крика «всем», а компьютеры кричат постоянно. Нажми «Крикнуть всем».'
  if (cables.rstp && cables.spare)
    return cables.main ? 'RSTP заметил второй путь и закрыл один порт. Кабель воткнут, лампочка горит, но данные по нему не ходят. Оборви основной и посмотри, что будет.' : 'Основной кабель оборван, и RSTP открыл запасной. Обычно на это уходит секунда-другая, люди могут и не заметить.'
  return shouted ? 'Путь один, поэтому крик услышали все по одному разу, и стало тихо.' : 'Путь один, петли нет. Крикни и посчитай, сколько раз услышат.'
}

function Cable({ id, cables, air, beat }: { id: LinkId; cables: Cables; air: Air; beat: number }) {
  const still = useReducedMotion()
  const plugged = cables[id]
  const open = openLinks(cables).includes(id)
  const copies = air.copies.filter((copy) => copy.link === id)
  return (
    <div className="space-y-1">
      <p className="text-center text-[13px] text-ink-2">{id === 'main' ? 'основной' : 'второй'}</p>
      <div className="relative h-7">
        <span aria-hidden className={cx('absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full transition-colors duration-200', !plugged ? 'border-t-2 border-dashed border-steel' : open ? 'bg-lan' : 'bg-steel')} />
        {plugged && !open && (
          <span className="absolute top-1/2 right-0 grid size-7 -translate-y-1/2 place-items-center rounded-md bg-ink text-white">
            <Pause aria-hidden className="size-4" />
          </span>
        )}
        {!plugged && <X aria-hidden className="absolute top-1/2 left-1/2 size-5 -translate-1/2 text-bad" strokeWidth={3} />}
        {/* Слой шириной с кабель: 100% - это весь путь. */}
        {copies.map((copy, index) => (
          <motion.span
            key={`${beat} ${copy.to} ${index}`}
            aria-hidden
            className="absolute inset-y-0 left-0 w-full"
            initial={{ x: still ? '50%' : copy.to === 'b' ? '0%' : '100%' }}
            animate={{ x: still ? '50%' : copy.to === 'b' ? '100%' : '0%' }}
            transition={{ duration: still ? 0 : TICK / 1000, ease: 'linear' }}
          >
            <span className="absolute top-0 -left-3.5 grid size-7 place-items-center rounded-md bg-ink text-white ring-2 ring-paper">
              <Megaphone className="size-4" />
            </span>
          </motion.span>
        ))}
      </div>
      <p className="h-5 text-center text-[13px]">{!plugged ? (id === 'main' ? 'оборван' : 'не воткнут') : open ? '' : 'порт закрыт'}</p>
    </div>
  )
}

function Side({ name, hosts }: { name: string; hosts: { name: string; icon: LucideIcon }[] }) {
  return (
    <div className="space-y-3">
      <div className="grid justify-items-center gap-1 rounded-lg bg-ink px-1 py-3 text-center text-white">
        <Network aria-hidden className="size-6" />
        <span className="text-[14px] font-semibold">{name}</span>
      </div>
      <ul className="grid gap-2">
        {hosts.map(({ name: host, icon: Icon }) => (
          <li key={host} className="flex items-center justify-center gap-1.5 text-[14px]">
            <Icon aria-hidden className="size-5 shrink-0" strokeWidth={1.75} />
            {host}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Второй кабель между свитчами, один крик и счётчик, который не останавливается. */
export default function Loop() {
  const [cables, setCables] = useState<Cables>({ main: true, spare: true, rstp: false })
  const [air, setAir] = useState(SILENCE)
  const [beat, setBeat] = useState(0)
  const [shouted, setShouted] = useState(false)
  const flying = air.copies.length > 0

  useEffect(() => {
    if (!flying) return
    const timer = setInterval(() => {
      setAir((now) => step(cables, now))
      setBeat((now) => now + 1)
    }, TICK)
    return () => clearInterval(timer)
  }, [flying, cables])

  const cry = () => {
    // Новый крик считаем с нуля: так видно, сколько раз услышат именно его.
    setAir(shout(cables, SILENCE))
    setBeat(beat + 1)
    setShouted(true)
  }
  const change = (patch: Partial<Cables>) => {
    setCables({ ...cables, ...patch })
    if (!flying) {
      setAir(SILENCE)
      setShouted(false)
    }
  }
  const storm = flying && openLinks(cables).length === 2

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button look="primary" onClick={cry}>
          <Megaphone aria-hidden className="size-4" />
          Крикнуть всем
        </Button>
        <Button aria-pressed={cables.spare} onClick={() => change({ spare: !cables.spare })}>
          {cables.spare ? 'Вынуть второй кабель' : 'Воткнуть второй кабель'}
        </Button>
        <Button aria-pressed={!cables.main} onClick={() => change({ main: !cables.main })}>
          {cables.main ? 'Оборвать основной' : 'Починить основной'}
        </Button>
        <Segmented label="Защита от петель" options={[{ value: 'off', label: 'Без защиты' }, { value: 'on', label: 'RSTP' }]} value={cables.rstp ? 'on' : 'off'} onChange={(value) => change({ rstp: value === 'on' })} />
      </div>

      <div className="mx-auto grid max-w-[620px] grid-cols-[92px_minmax(0,1fr)_92px] gap-x-4 sm:grid-cols-[130px_minmax(0,1fr)_130px]">
        <Side name="Свитч 1" hosts={[{ name: 'Марина', icon: Monitor }, { name: 'Принтер', icon: Printer }]} />
        <div className="space-y-1">
          <Cable id="main" cables={cables} air={air} beat={beat} />
          <Cable id="spare" cables={cables} air={air} beat={beat} />
        </div>
        <Side name="Свитч 2" hosts={[{ name: 'Директор', icon: Monitor }, { name: 'Камера', icon: Cctv }]} />
      </div>

      <p className="flex flex-wrap items-baseline gap-x-3 text-[16px]">
        Один крик услышали
        <span className={cx('text-3xl font-semibold tabular-nums', storm && 'text-bad')}>{air.heard}</span>
        <span className="text-ink-2">раз. Хватило бы трёх: по одному на каждого, кроме Марины.</span>
      </p>
      <p role="status" className="min-h-[4.6em] max-w-[68ch] text-[16px]">
        {told(cables, storm, shouted)}
      </p>
    </div>
  )
}
