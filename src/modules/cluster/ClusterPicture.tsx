import { useCallback, useRef, useState } from 'react'
import { DoorClosed, DoorOpen, Pause, Signpost, Users } from 'lucide-react'
import { setLoad, setNode, type Cluster, type KubeNode, type KubeVisit, type Pod } from '@/core/cluster'
import { clock } from '@/core/shell/format'
import { cx } from '@/shared/cx'
import { workInfo } from '@/shared/devops/works'
import { plural } from '@/shared/plural'
import { Segmented } from '@/shared/ui'
import { useCluster } from './bench'
import { setSpeed, useSpeed, type Speed } from './clock'
import { Flights } from './Flights'
import { cardPlace, commandsFor, tailOf } from './look'
import { AnswerChip } from './marks'
import { PodCard } from './PodCard'
import { Rack, Waiting } from './Rack'
import { ask, sumOf } from './requests'
import { useMinute } from './traffic'
import { WantHave } from './WantHave'

const MAX_LOAD = 300

/** Что сказать на экране, когда щёлкнули питанием. */
const powerNote = ({ name, up, control }: KubeNode) =>
  !up
    ? `Сервер ${name} загружается, это займёт секунд двадцать.`
    : control
      ? `Сервер ${name} погас, а на нём жила управляющая часть. kubectl теперь не ответит, но готовые поды работают.`
      : `Сервер ${name} погас. Кластеру об этом никто не сказал.`

const change = (edit: (cluster: Cluster) => Cluster, note?: string) => useCluster.getState().act((machine) => (machine.kube ? { ...machine, kube: edit(machine.kube) } : machine), note)

function People({ load }: { load: number }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span data-spot="people" className="grid size-11 shrink-0 place-items-center rounded-full bg-wan text-white">
        <Users aria-hidden className="size-5.5" />
      </span>
      <div className="min-w-0 text-[14px]">
        <label htmlFor="cluster-load" className="block leading-5 whitespace-nowrap">
          <b className="font-semibold">Покупатели:</b> <span className="tabular-nums">{load} в секунду</span>
        </label>
        <input id="cluster-load" type="range" min={0} max={MAX_LOAD} step={10} value={Math.min(load, MAX_LOAD)} onChange={(event) => change((cluster) => setLoad(cluster, Number(event.target.value)))} className="block h-9 w-full min-w-40 cursor-pointer accent-wan" />
      </div>
    </div>
  )
}

/** Вход с улицы и то, что услышал последний покупатель. */
function Door({ cluster, answer }: { cluster: Cluster; answer: KubeVisit | null }) {
  const { total, bad } = sumOf(useMinute((s) => s.minute))
  const [ingress] = cluster.ingresses
  const Icon = ingress ? DoorOpen : DoorClosed
  return (
    <div className="flex min-w-0 items-center gap-2.5 text-[14px] leading-5">
      <span data-spot="door" className={cx('grid size-11 shrink-0 place-items-center rounded-lg', ingress ? 'bg-wan-soft text-wan' : 'border-2 border-dashed border-ink-3 text-ink-2')}>
        <Icon aria-hidden className="size-5.5" />
      </span>
      <div className="min-w-0">
        <p className="truncate">
          <b className="font-semibold">{ingress ? 'Вход' : 'Входа пока нет'}</b> {ingress && <span className="font-mono text-[13px]">{ingress.host}</span>}
        </p>
        <p className="flex min-h-5 items-center gap-1.5 whitespace-nowrap">
          {cluster.load === 0 || !answer ? (
            'покупателей нет'
          ) : (
            <>
              {answer.status === null ? '' : 'отвечает'} <AnswerChip status={answer.status} />
              {answer.pod && <span className="font-mono text-[13px] text-ink-2">{tailOf(answer.pod)}</span>}
            </>
          )}
        </p>
        <p className="whitespace-nowrap tabular-nums" title="Счёт за последнюю минуту по часам кластера">
          {bad === 0 ? (
            total === 0 ? 'за минуту никого' : 'за минуту без ошибок'
          ) : (
            <>
              за минуту <b className="font-semibold text-bad">{bad.toLocaleString('ru')}</b> {plural(bad, 'ошибка', 'ошибки', 'ошибок')}, {Math.max(1, Math.round((bad / total) * 100))}&nbsp;%
            </>
          )}
        </p>
      </div>
    </div>
  )
}

const SPEEDS = [
  { value: '0', label: <Pause aria-label="Пауза" className="size-4" /> },
  { value: '1', label: '×1' },
  { value: '5', label: '×5' },
] as const

function Time({ now, speed }: { now: number; speed: Speed }) {
  return (
    <div className="text-[14px]">
      <p className="leading-5 whitespace-nowrap">
        <b className="font-semibold">Время</b> <span className="font-mono text-[13px] tabular-nums">{clock(now)}</span>
      </p>
      <Segmented label="Скорость времени" options={[...SPEEDS]} value={String(speed) as '0' | '1' | '5'} onChange={(value) => setSpeed(Number(value) as Speed)} className="-mb-0.5 p-0.5! [&_label]:px-2!" />
    </div>
  )
}

/** Постоянный адрес перед подами: длинная шина над всеми серверами. */
function ServiceBar({ cluster, quiet }: { cluster: Cluster; quiet: boolean }) {
  const service = cluster.services.find((item) => item.name === 'api') ?? cluster.services[0]
  if (!service)
    return (
      <p data-spot="service" className="flex h-8 items-center gap-2 rounded-lg border border-dashed border-ink-3 px-3 text-[14px] text-ink-2">
        <Signpost aria-hidden className="size-4 shrink-0" />
        Service пока нет: у подов только свои временные адреса
      </p>
    )
  const label = Object.entries(service.selector).map(([key, value]) => `${key}=${value}`)
  return (
    <p data-spot="service" className="flex h-8 items-center gap-x-3 overflow-hidden rounded-lg bg-lan px-3 text-[14px] whitespace-nowrap text-white">
      <Signpost aria-hidden className="size-4 shrink-0" />
      <span>
        <b className="font-semibold">Service</b> <span className="font-mono text-[13px]">{service.name}</span>
      </span>
      <span className="font-mono text-[13px]">
        {service.clusterIp}:{service.port}
      </span>
      {!quiet && (
        <span className="truncate @max-[620px]:hidden">
          ведёт к готовым подам с меткой <span className="font-mono text-[13px]">{label.join(', ')}</span>
        </span>
      )}
    </p>
  )
}

/** Живая картинка кластера: покупатели стучат во вход, Service раздаёт запросы подам на трёх серверах. */
export function ClusterPicture() {
  const cluster = useCluster((s) => s.state.kube)
  const quiet = useCluster((s) => s.active !== null && workInfo(s.active.id).kind === 'fix')
  const speed = useSpeed((s) => s.speed)
  const scene = useRef<HTMLElement>(null)
  const [picked, setPicked] = useState<{ name: string; left: number; top: number } | null>(null)
  const [answer, setAnswer] = useState<KubeVisit | null>(() => cluster && ask(cluster, 0))
  const close = useCallback(() => setPicked(null), [])
  if (!cluster) return null

  const homeless = cluster.pods.filter((pod) => pod.node === null)
  const crowd = Math.max(...cluster.nodes.map((node) => cluster.pods.filter((pod) => pod.node === node.name).length))
  const pod = cluster.pods.find((item) => item.name === picked?.name)
  const pick = (target: Pod, unit: Element) => {
    if (target.name === picked?.name || !scene.current) return setPicked(null)
    setPicked({ name: target.name, ...cardPlace(scene.current.getBoundingClientRect(), unit.getBoundingClientRect()) })
    useCluster.getState().setDraft(commandsFor(target, cluster)[0].line)
  }
  return (
    <section ref={scene} aria-label="Кластер" className="@container relative">
      <div className="grid items-end gap-x-4 gap-y-2.5 @min-[430px]:grid-cols-2 @min-[860px]:grid-cols-[minmax(max-content,1fr)_auto_auto_auto]">
        <People load={cluster.load} />
        <Door cluster={cluster} answer={answer} />
        <WantHave cluster={cluster} />
        <Time now={cluster.now} speed={speed} />
      </div>
      <div className="mt-2">
        <ServiceBar cluster={cluster} quiet={quiet} />
      </div>
      <Waiting pods={homeless} cluster={cluster} picked={picked?.name ?? null} onPick={pick} />
      <div className="mt-2 grid gap-2 @min-[620px]:grid-cols-3">
        {cluster.nodes.map((node) => (
          <Rack
            key={node.name}
            node={node}
            cluster={cluster}
            tight={crowd > 3}
            low={homeless.length > 0 && crowd <= 2}
            picked={picked?.name ?? null}
            onPick={pick}
            onPower={() => change((now) => setNode(now, node.name, !node.up), powerNote(node))}
          />
        ))}
      </div>
      <Flights scene={scene} cluster={cluster} running={speed > 0} onAnswer={setAnswer} />
      {pod && picked && <PodCard key={pod.name} pod={pod} cluster={cluster} place={{ left: picked.left, top: picked.top }} quiet={quiet} onClose={close} />}
    </section>
  )
}
