import { AnimatePresence, motion } from 'framer-motion'
import { Crown, Power, RotateCw, Server } from 'lucide-react'
import type { Cluster, KubeNode, Pod } from '@/core/cluster'
import { cx } from '@/shared/cx'
import { isDark, nodeOf, promisedCpu, shownReady, statusOf, tagOf, tailOf, toneOf } from './look'
import { Lamp, VersionChip } from './marks'

export interface PodPick {
  picked: string | null
  /** unit - сам под на картинке: по нему встанет карточка. */
  onPick: (pod: Pod, unit: Element) => void
}

/** Под в стойке: имя, версия, состояние, перезапуски, память. Весь под - кнопка. */
function PodUnit({ pod, cluster, tight, picked, onPick }: PodPick & { pod: Pod; cluster: Cluster; tight: boolean }) {
  const node = nodeOf(cluster, pod)
  const tone = toneOf(pod, cluster)
  const ready = shownReady(pod, node)
  const status = statusOf(pod)
  const limit = pod.spec.limits.mem ?? node?.mem ?? 1
  const share = Math.min(1, pod.mem / limit)
  const off = node !== undefined && isDark(cluster, node)
  return (
    <motion.li initial={{ opacity: 0, y: -10 }} animate={{ opacity: off ? 0.5 : 1, y: 0 }} exit={{ opacity: 0, y: 10 }} transition={{ duration: 0.25 }} className="min-w-0">
      <button
        type="button"
        data-spot={`pod:${pod.name}`}
        data-pod
        aria-expanded={picked === pod.name}
        aria-label={`Под ${pod.name}, версия ${tagOf(pod.spec.image)}, ${status}, готово ${ready ? 1 : 0} из 1, перезапусков ${pod.restarts}, память ${Math.round(pod.mem)} МиБ`}
        title={pod.name}
        onClick={(event) => onPick(pod, event.currentTarget)}
        className={cx('flex h-[42px] w-full flex-col justify-center rounded-md px-2 text-left font-mono text-[13px] leading-[18px] transition-colors duration-150', picked === pod.name ? 'bg-ink/12' : 'hover:bg-ink/6')}
      >
        <span className="flex w-full items-center gap-1.5">
          <Lamp tone={tone} />
          {/* Начало имени у копий одинаковое: тесно - прячется оно, а не хвост. */}
          <span className="flex min-w-0 flex-1 font-medium">
            {!tight && <span className="truncate">{pod.name.slice(0, -tailOf(pod.name).length)}</span>}
            <span className="shrink-0">{tailOf(pod.name)}</span>
          </span>
          {/* В тесноте хвост имени не говорит, чья это копия: у чужих вместо версии стоит имя программы. */}
          {tight && pod.spec.name !== 'api' ? <span className="shrink-0 rounded bg-office-soft px-1.5 font-semibold text-office">{pod.spec.name}</span> : <VersionChip tag={tagOf(pod.spec.image)} />}
        </span>
        <span className="flex w-full items-center gap-2 pl-4 text-ink-2">
          <span className={cx('min-w-0 truncate', tone === 'bad' && 'font-semibold text-bad')}>{status}</span>
          {!tight && <span>{ready ? '1/1' : '0/1'}</span>}
          {(pod.restarts > 0 || !tight) && (
            <span className={cx('inline-flex shrink-0 items-center gap-0.5', pod.restarts > 0 && 'font-semibold text-bad')}>
              <RotateCw aria-hidden className="size-3" />
              {pod.restarts}
            </span>
          )}
          {pod.running && !tight && (
            <span className="ml-auto flex shrink-0 items-center gap-1.5 @min-[620px]:@max-[859px]:hidden">
              <span className="h-1.5 w-10 overflow-hidden rounded-full bg-ink/12">
                <span className={cx('block h-full origin-left rounded-full transition-transform duration-500', share > 0.9 ? 'bg-bad' : 'bg-ink-3')} style={{ transform: `scaleX(${share})` }} />
              </span>
              {Math.round(pod.mem)}Mi
            </span>
          )}
        </span>
      </button>
    </motion.li>
  )
}

/** Поды без сервера: планировщик ещё не нашёл им места. */
export function Waiting({ pods, cluster, ...pick }: PodPick & { pods: Pod[]; cluster: Cluster }) {
  if (pods.length === 0) return null
  return (
    <section aria-label="Поды без сервера" className="mt-2 rounded-lg border border-dashed border-ink-3 px-1.5 py-0.5">
      <ul className="grid gap-x-2 @min-[620px]:grid-cols-3">
        <AnimatePresence initial={false}>
          {pods.map((pod) => (
            <PodUnit key={pod.name} pod={pod} cluster={cluster} tight={pods.length > 3} {...pick} />
          ))}
        </AnimatePresence>
      </ul>
    </section>
  )
}

/** Сервер-стойка: кто на нём живёт и кнопка питания. */
export function Rack({ node, cluster, tight, low, onPower, ...pick }: PodPick & { node: KubeNode; cluster: Cluster; tight: boolean; low: boolean; onPower: () => void }) {
  const pods = cluster.pods.filter((pod) => pod.node === node.name).sort((a, b) => a.spec.name.localeCompare(b.spec.name) || a.created - b.created || a.name.localeCompare(b.name))
  const cpu = promisedCpu(cluster, node.name)
  const dark = isDark(cluster, node)
  const Mark = node.control ? Crown : Server
  return (
    <section aria-label={`Сервер ${node.name}`} className="min-w-0 overflow-hidden rounded-lg border border-line bg-paper">
      <header className={cx('flex h-9 items-center gap-2 pl-2.5 text-[13px] text-white transition-colors duration-300', dark ? 'bg-ink-3' : 'bg-ink')}>
        <span title={node.control ? 'Главный сервер: на нём живёт управляющая часть, с ней говорит kubectl' : 'Рабочий сервер'}>
          <Mark aria-hidden className={cx('size-4 shrink-0', node.control ? 'text-white' : 'text-steel')} />
          {node.control && <span className="sr-only">Главный</span>}
        </span>
        <h3 className="font-mono text-[14px] font-semibold whitespace-nowrap">{node.name}</h3>
        <span className="flex items-center gap-1.5 font-mono">
          <span aria-hidden className={cx('size-2 rounded-full', node.ready ? 'bg-[#74d79f]' : 'bg-[#ff9d94]')} />
          {node.ready ? 'Ready' : 'NotReady'}
          {node.cordoned && <span className="text-steel">,cordon</span>}
        </span>
        <span title={`Процессор: подам обещано ${cpu}m из ${node.cpu}m`} className={cx('ml-auto font-mono whitespace-nowrap text-steel @min-[620px]:@max-[859px]:invisible @min-[620px]:@max-[859px]:w-0', dark && 'invisible')}>
          <span className="sr-only">Процессора обещано подам: </span>
          cpu {Math.round((cpu / node.cpu) * 100)}%
        </span>
        <button
          type="button"
          onClick={onPower}
          aria-label={node.up ? `Выключить сервер ${node.name}` : `Включить сервер ${node.name}`}
          title={node.up ? 'Выключить сервер' : 'Включить сервер'}
          className={cx('grid size-9 shrink-0 place-items-center transition-colors duration-150 hover:bg-white/15', node.up ? 'text-[#74d79f]' : 'text-white')}
        >
          <Power aria-hidden className="size-4.5" strokeWidth={2.5} />
        </button>
      </header>
      <ul className={cx('grid content-start gap-x-1 p-1', tight && 'grid-cols-2 @min-[620px]:@max-[859px]:grid-cols-1', low ? '@min-[620px]:min-h-[92px]' : '@min-[620px]:min-h-[134px]')}>
        <AnimatePresence initial={false}>
          {pods.map((pod) => (
            <PodUnit key={pod.name} pod={pod} cluster={cluster} tight={tight} {...pick} />
          ))}
        </AnimatePresence>
        {pods.length === 0 && <li className="px-2 py-2.5 text-[14px] text-ink-3">{dark ? (node.up ? 'Загружается' : 'Выключен') : 'Подов нет'}</li>}
      </ul>
    </section>
  )
}
