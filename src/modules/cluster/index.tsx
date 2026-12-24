import { BenchLayout, TerminalView, WorkPanel } from '@/shared/bench'
import { useCluster } from './bench'
import { useClock } from './clock'
import { ClusterPicture } from './ClusterPicture'

/** «Кластер»: сверху живая картинка трёх серверов, под ней терминал с kubectl, рядом задание. */
export default function ClusterModule() {
  useClock()
  return (
    <>
      <h1 className="sr-only">Кластер Kubernetes</h1>
      <BenchLayout panel={<WorkPanel useBench={useCluster} />} picture={<ClusterPicture />} terminal={<TerminalView useBench={useCluster} title="Терминал ноутбука, kubectl настроен" />} />
    </>
  )
}
