import { brainUp, terminate } from './draft'
import { power } from './nodes'
import { change } from './tick'
import type { Cluster } from './types'

/** Кнопки картинки: то же самое, что сделала бы команда. Без управляющей части удалять и масштабировать некому. */

export const deletePod = (cluster: Cluster, name: string): Cluster =>
  brainUp(cluster)
    ? change(cluster, (c) => {
        const pod = c.pods.find((item) => item.name === name)
        if (pod) terminate(c, pod)
      })
    : cluster

/** Выдернуть сервер из розетки или включить снова. Кластеру об этом никто не сообщает. */
export const setNode = (cluster: Cluster, name: string, up: boolean): Cluster => change(cluster, (c) => power(c, name, up))

export const scale = (cluster: Cluster, deployment: string, replicas: number): Cluster =>
  brainUp(cluster)
    ? change(cluster, (c) => {
        const dep = c.deployments.find((item) => item.name === deployment)
        if (dep) dep.replicas = Math.max(0, Math.round(replicas))
      })
    : cluster

/** Сколько запросов в секунду шлют покупатели. */
export const setLoad = (cluster: Cluster, rps: number): Cluster => ({ ...cluster, load: Math.max(0, rps) })
