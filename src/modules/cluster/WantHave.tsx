import { Minus, Plus } from 'lucide-react'
import { scale, type Cluster } from '@/core/cluster'
import { cx } from '@/shared/cx'
import { plural } from '@/shared/plural'
import { IconButton } from '@/shared/ui'
import { useCluster } from './bench'
import { balanceOf, brainUp, mainDeployment } from './look'
import { VersionChip } from './marks'

const MAX_COPIES = 12

/** Главная мысль Kubernetes: ты говоришь, сколько хочешь, а кластер добивается, чтобы столько и было. */
export function WantHave({ cluster }: { cluster: Cluster }) {
  const deployment = mainDeployment(cluster)
  if (!deployment)
    return (
      <p className="min-w-52 self-center text-[14px] leading-5">
        <b className="block font-semibold">Хочу и есть</b>
        Пока ничего не просили.
      </p>
    )
  const { want, tag, ready, versions, even } = balanceOf(cluster, deployment)
  const hpa = cluster.hpas.find((item) => item.deployment === deployment.name)
  const heard = brainUp(cluster)
  const set = (replicas: number) =>
    useCluster
      .getState()
      .act((machine) => (machine.kube ? { ...machine, kube: scale(machine.kube, deployment.name, replicas) } : machine), `Теперь просим ${replicas} ${plural(replicas, 'копию', 'копии', 'копий')} ${deployment.name}. То же самое: kubectl scale deployment ${deployment.name} --replicas=${replicas}`)
  return (
    <div className="flex items-end gap-3 text-[14px]">
      <div>
        <p className="flex items-center gap-1.5 leading-5">
          <b className="font-semibold">Хочу</b> <VersionChip tag={tag} />
          {hpa && (
            <span title={`Число копий меняет автомат HPA: от ${hpa.min} до ${hpa.max}`} className="font-mono text-[13px] text-ink-2">
              HPA
            </span>
          )}
        </p>
        <div className="flex h-10 items-center">
          <IconButton size="sm" className="size-9!" label="Убавить копию" disabled={want === 0 || !heard} onClick={() => set(want - 1)}>
            <Minus aria-hidden className="size-4" />
          </IconButton>
          <span className="w-9 text-center text-2xl font-semibold tabular-nums">{want}</span>
          <IconButton size="sm" className="size-9!" label="Прибавить копию" disabled={want >= MAX_COPIES || !heard} onClick={() => set(want + 1)}>
            <Plus aria-hidden className="size-4" />
          </IconButton>
        </div>
      </div>
      <span aria-hidden className={cx('pb-1 text-2xl leading-8 font-semibold', even ? 'text-ok' : 'text-bad')}>
        {even ? '=' : '≠'}
      </span>
      <div className="min-w-24">
        <p className="leading-5">
          <b className="font-semibold">Есть</b> <span className="text-ink-2">{even ? 'сошлось' : 'не сошлось'}</span>
        </p>
        <p className="flex h-10 items-center gap-2">
          <span className="text-2xl font-semibold tabular-nums">{ready}</span>
          <span className="flex flex-col gap-0.5">
            {versions.map((version) => (
              <VersionChip key={version.tag} tag={version.tag} count={version.count} />
            ))}
          </span>
        </p>
      </div>
      <p role="status" className="sr-only">
        Хочу {want}, готово {ready}. {even ? 'Сошлось.' : 'Не сошлось.'}
      </p>
    </div>
  )
}
