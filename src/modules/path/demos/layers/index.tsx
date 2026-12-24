import { useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Globe, Laptop, RotateCcw, Router } from 'lucide-react'
import { cx } from '@/shared/cx'
import { PLAN } from '@/shared/net/plan'
import { Button, Rich, Tape } from '@/shared/ui'
import { STAGES, type Layer, type LayerId } from './logic'

const PLACES = [
  { name: 'Ноутбук', icon: Laptop },
  { name: 'Роутер', icon: Router },
  { name: 'Сайт', icon: Globe },
] as const

/** Внешний конверт красится по участку: дома зелёный, за роутером фиолетовый. */
const look = (id: LayerId, atRouter: boolean) => (id === 'mac' ? (atRouter ? 'border-wan bg-wan-soft' : 'border-lan bg-lan-soft') : id === 'data' ? 'border-ink bg-paper' : id === 'ip' ? 'border-ink-3 bg-sunken' : 'border-ink-3 bg-paper')

function Envelope({ layer, open, onOpen, className, children }: { layer: Layer; open: boolean; onOpen: () => void; className: string; children?: ReactNode }) {
  const still = useReducedMotion()
  return (
    <motion.div initial={still ? false : { opacity: 0, scale: 1.05 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25 }} className={cx('rounded-lg border-2 p-1.5', className)}>
      <button type="button" aria-pressed={open} onClick={onOpen} className={cx('flex w-full flex-wrap items-baseline gap-x-3 rounded-md px-2 py-1 text-left text-[15px] hover:bg-ink/8', open && 'bg-ink/8')}>
        <b className={cx('font-semibold', open && 'underline underline-offset-4')}>{layer.name}</b>
        {layer.from ? (
          <span className="flex flex-wrap items-baseline gap-x-2">
            <Rich text={layer.from} />
            <span className="text-ink-2">→</span>
            <Rich text={layer.to!} />
          </span>
        ) : (
          <span>«Открой {PLAN.siteName}»</span>
        )}
      </button>
      {children && <div className="mt-1">{children}</div>}
    </motion.div>
  )
}

/** Записку кладут в конверты, на роутере меняют внешний, на сайте всё снимают. */
export default function Layers() {
  const [at, setAt] = useState(3)
  const [open, setOpen] = useState<LayerId>('mac')
  const stage = STAGES[at]!
  const chosen = stage.layers.find((layer) => layer.id === open) ?? stage.layers[0]!

  const go = (next: number) => {
    setAt(next)
    setOpen(STAGES[next]!.fresh ?? 'data')
  }
  // Собираем изнутри наружу: каждый следующий конверт обнимает предыдущие.
  const letter = stage.layers.reduceRight<ReactNode>(
    (inside, layer) => (
      // Конверт на роутере новый, поэтому и ключ новый: видно, как его надели.
      <Envelope key={`${layer.id} ${layer.from}`} layer={layer} open={chosen.id === layer.id} onOpen={() => setOpen(layer.id)} className={look(layer.id, stage.place === 'Роутер')}>
        {inside}
      </Envelope>
    ),
    null,
  )

  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px]">
        {PLACES.map(({ name, icon: Icon }, index) => (
          <li key={name} aria-current={stage.place === name ? 'step' : undefined} className="flex items-center gap-3">
            {index > 0 && <ArrowRight aria-hidden className="size-4 text-ink-3" />}
            {stage.place === name ? (
              <Tape className="text-[15px]">
                <Icon aria-hidden className="size-4" />
                {name}
              </Tape>
            ) : (
              <span className="flex items-center gap-1.5 text-ink-2">
                <Icon aria-hidden className="size-4" />
                {name}
              </span>
            )}
          </li>
        ))}
      </ol>
      <div className="grid gap-5 min-[720px]:grid-cols-[minmax(0,1fr)_250px]">
        <div className="min-h-[190px] content-center">{letter}</div>
        <section aria-label="Выбранный слой">
          <h4 className="text-[17px] font-semibold">{chosen.name}</h4>
          <p className="mt-1 text-[15px]">{chosen.reads}</p>
        </section>
      </div>
      <p role="status" className="min-h-[4.6em] max-w-[68ch] text-[16px]">
        <Rich text={stage.told} />
      </p>
      <div className="flex flex-wrap gap-2">
        <Button look="primary" onClick={() => go((at + 1) % STAGES.length)}>
          {stage.button}
          {at === STAGES.length - 1 ? <RotateCcw aria-hidden className="size-4" /> : <ArrowRight aria-hidden className="size-4" />}
        </Button>
        {at > 0 && at < STAGES.length - 1 && (
          <Button look="ghost" onClick={() => go(0)}>
            С пустой записки
          </Button>
        )}
      </div>
    </div>
  )
}
