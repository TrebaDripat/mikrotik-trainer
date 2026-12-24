import { useEffect, useRef } from 'react'
import { Trash2, X } from 'lucide-react'
import { deletePod, type Cluster, type Pod } from '@/core/cluster'
import { cx } from '@/shared/cx'
import { Button, IconButton, Rich } from '@/shared/ui'
import { useCluster } from './bench'
import { brainUp, CARD_WIDTH, commandsFor, explainPod, nodeOf, shownReady, statusOf } from './look'

/**
 * Что с подом: причина простыми словами и команды, которые скажут то же самое. quiet - идёт поломка:
 * остаются только факты, причину ученик ищет сам.
 */
export function PodCard({ pod, cluster, place, quiet, onClose }: { pod: Pod; cluster: Cluster; place: { left: number; top: number }; quiet: boolean; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null)
  const draft = useCluster((s) => s.draft)
  const ran = useCluster((s) => s.typed.length)
  const before = useRef(ran)

  // Команду выполнили: карточка уходит, чтобы не закрывать ответ.
  useEffect(() => {
    if (ran !== before.current) onClose()
  }, [ran, onClose])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (!target || card.current?.contains(target) || target.closest('[data-pod]')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [onClose])

  const minutes = Math.floor((cluster.now - pod.created) / 60_000)
  const facts: [string, string][] = [
    ['Состояние', `${statusOf(pod)}, ${shownReady(pod, nodeOf(cluster, pod)) ? '1/1' : '0/1'}`],
    ['Сервер', pod.node ?? 'ещё не выбран'],
    ['Адрес', pod.ip ?? 'пока нет'],
    ['Хозяин', pod.owner ?? 'никто, создан руками'],
    ['Возраст', minutes < 1 ? 'меньше минуты' : minutes < 180 ? `${minutes} мин` : minutes < 2880 ? `${Math.floor(minutes / 60)} ч` : `${Math.floor(minutes / 1440)} дн`],
    ['Перезапусков', String(pod.restarts)],
  ]
  return (
    <div
      ref={card}
      role="dialog"
      aria-label={`Под ${pod.name}`}
      className="absolute z-20 space-y-2.5 rounded-xl border border-ink-3 bg-paper p-3.5 text-[15px] shadow-panel"
      style={{ width: `min(${CARD_WIDTH}px, calc(100% - 16px))`, ...place }}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="pt-1.5 font-mono text-[14px] font-semibold [overflow-wrap:anywhere]">{pod.name}</h3>
        <IconButton look="ghost" size="sm" label="Закрыть" onClick={onClose} className="-mt-1 -mr-1.5 size-9!">
          <X aria-hidden className="size-4.5" />
        </IconButton>
      </div>
      {!quiet && (
        <p className="leading-snug">
          <Rich text={explainPod(pod, cluster)} />
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[14px]">
        {facts.map(([name, value]) => (
          <div key={name} className={cx('flex min-w-0 gap-1.5', (name === 'Состояние' || name === 'Хозяин') && 'col-span-2')}>
            <dt className="shrink-0 text-ink-2">{name}</dt>
            <dd className="min-w-0 truncate font-mono text-[13px] leading-[21px]" title={value}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        {commandsFor(pod, cluster).map(({ kind, line }) => (
          <Button key={kind} size="sm" aria-pressed={draft === line} look={draft === line ? 'primary' : 'secondary'} className="h-9! font-mono" title={line} onClick={() => useCluster.getState().setDraft(line)}>
            {kind}
          </Button>
        ))}
        <Button
          size="sm"
          className="ml-auto h-9!"
          disabled={pod.deletedAt !== null || !brainUp(cluster)}
          onClick={() => {
            useCluster.getState().act((machine) => (machine.kube ? { ...machine, kube: deletePod(machine.kube, pod.name) } : machine), `Под ${pod.name} удаляют кнопкой. То же самое сделает kubectl delete pod ${pod.name}`)
            onClose()
          }}
        >
          <Trash2 aria-hidden className="size-4" />
          Удалить под
        </Button>
      </div>
      <p className="text-[14px] text-ink-2">Команда уже стоит в терминале, осталось нажать Enter.</p>
    </div>
  )
}
