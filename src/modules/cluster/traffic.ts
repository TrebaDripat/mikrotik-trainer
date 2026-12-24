import { create } from 'zustand'
import { useCluster } from './bench'
import { addSlice, wholeMinute, type Slice } from './requests'

/** Счёт запросов за последнюю минуту по часам кластера. */
const { kube: first } = useCluster.getState().state
export const useMinute = create<{ minute: Slice[] }>()(() => ({ minute: first ? wholeMinute(first) : [] }))

useCluster.subscribe((now, before) => {
  const { kube } = now.state
  if (!kube || kube === before.state.kube) return
  // Начали другое задание: прежняя минута к нему не относится.
  const another = now.active !== null && now.active.start !== before.active?.start
  useMinute.setState(({ minute }) => ({ minute: another ? wholeMinute(kube) : addSlice(minute, kube) }))
})
