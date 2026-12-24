import { useId, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { cx } from '@/shared/cx'
import { Rich } from '@/shared/ui'
import { APPS, matches, PODS, relabel, STRAY, strays, told, VERSIONS, type App, type Pod, type Selector } from './logic'

/** Строка YAML, в которой значение можно выбрать. */
function Line({ name, label, value, onChange, children }: { name: string; label: string; value: string; onChange: (value: string) => void; children: ReactNode }) {
  const id = useId()
  return (
    <span className="inline-flex items-center gap-2 font-mono text-[14px]">
      <label htmlFor={id}>
        <span aria-hidden>{name}:</span>
        <span className="sr-only">{label}</span>
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className="h-9 rounded-lg border border-line bg-paper px-2 font-mono text-[14px] text-ink hover:border-ink-3">
        {children}
      </select>
    </span>
  )
}

const Apps = () =>
  APPS.map((app) => (
    <option key={app} value={app}>
      {app}
    </option>
  ))

/** Отвод от Service к поду: по нему идут запросы покупателей. */
function Wire({ busy, turn }: { busy: boolean; turn: number }) {
  const still = useReducedMotion()
  return (
    <span aria-hidden className="absolute top-1/2 right-full flex h-3 w-6 -translate-y-1/2 items-center sm:w-10">
      <span className={cx('w-full', busy ? 'h-0.5 bg-lan' : 'border-t-2 border-dashed border-line')} />
      {busy && !still && (
        <motion.span className="absolute inset-0" initial={{ x: '0%', opacity: 0 }} animate={{ x: ['0%', '100%'], opacity: [1, 1] }} transition={{ duration: 0.6, delay: turn * 0.35, repeat: Infinity, repeatDelay: 0.9, ease: 'linear' }}>
          <span className="block size-3 -translate-x-1/2 rounded-full border-2 border-wan bg-paper" />
        </motion.span>
      )}
    </span>
  )
}

function PodRow({ pod, turn, share, onLabel }: { pod: Pod; turn: number; share: number | null; onLabel: (app: App) => void }) {
  const broken = share !== null && pod.inside === 'web'
  return (
    <li className={cx('relative space-y-1 rounded-lg border px-3 py-2 transition-colors duration-200', share === null ? 'border-line bg-paper' : broken ? 'border-bad bg-bad-soft' : 'border-lan bg-lan-soft')}>
      <Wire busy={share !== null} turn={turn} />
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[14px]">
        <b className="font-mono font-semibold">{pod.name}</b>
        <span className={cx('font-medium', share === null ? 'text-ink-3' : broken ? 'text-bad' : 'text-lan')}>
          {share === null ? 'запросов нет' : `${share}\u00a0%${broken ? ', ошибка' : ''}`}
          {share !== null && !broken && <span className="max-sm:sr-only"> запросов</span>}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Line name="app" label={`Метка app на поде ${pod.name}`} value={pod.app} onChange={(value) => onLabel(value as App)}>
          <Apps />
        </Line>
        <span className="font-mono text-[14px]">version: {pod.version}</span>
        <span className="font-mono text-[14px] text-ink-2 max-sm:hidden">{pod.ip}</span>
      </div>
    </li>
  )
}

/** Метки и селектор: ученик меняет их и видит, до каких подов дойдут запросы. */
export default function Labels() {
  const [selector, setSelector] = useState<Selector>({ app: 'api', version: null })
  const [pods, setPods] = useState<readonly Pod[]>(PODS)
  const got = pods.filter((pod) => matches(selector, pod))

  return (
    <div className="space-y-4">
      <div className="grid gap-3 min-[760px]:grid-cols-[230px_minmax(0,1fr)] min-[760px]:gap-0">
        <section aria-label="Service api" className="rounded-lg bg-ink px-4 py-3 text-white min-[760px]:self-center">
          <h4 className="font-semibold">
            Service <span className="font-mono">api</span>
          </h4>
          <p className="mt-1 font-mono text-[14px] text-steel">selector:</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5 min-[760px]:flex-col min-[760px]:pl-4">
            <Line name="app" label="Селектор: метка app" value={selector.app} onChange={(value) => setSelector({ ...selector, app: value as App })}>
              <Apps />
            </Line>
            <Line name="version" label="Селектор: метка version" value={selector.version ?? ''} onChange={(value) => setSelector({ ...selector, version: VERSIONS.find((version) => version === value) ?? null })}>
              <option value="">любая</option>
              {VERSIONS.map((version) => (
                <option key={version} value={version}>
                  {version}
                </option>
              ))}
            </Line>
          </div>
          <p className="mt-3 text-[14px] text-steel max-[759px]:hidden">Кому отдаёт запросы:</p>
          <p className="min-h-[4.5em] font-mono text-[14px] max-[759px]:hidden">{got.length === 0 ? '<unset>' : got.map((pod) => pod.ip).join(', ')}</p>
        </section>
        <div className="relative pl-6 sm:pl-10 min-[760px]:ml-6">
          <span aria-hidden className={cx('absolute top-10 bottom-10 left-0 w-0.5', got.length > 0 ? 'bg-lan' : 'bg-line')} />
          <span aria-hidden className={cx('absolute top-1/2 right-full h-0.5 w-6 max-[759px]:hidden', got.length > 0 ? 'bg-lan' : 'bg-line')} />
          <ul className="space-y-2">
            {pods.map((pod) => (
              <PodRow key={pod.name} pod={pod} turn={got.indexOf(pod)} share={got.includes(pod) ? Math.round(100 / got.length) : null} onLabel={(app) => setPods(relabel(pods, pod.name, app))} />
            ))}
          </ul>
        </div>
      </div>
      <div role="status" className="min-h-[7em] max-w-[68ch] space-y-1.5 text-[16px] sm:min-h-[4.8em]">
        <p>
          <Rich text={told(selector, pods)} />
        </p>
        {strays(pods).length > 0 && (
          <p className="text-ink-2">
            <Rich text={STRAY} />
          </p>
        )}
      </div>
    </div>
  )
}
