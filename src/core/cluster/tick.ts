import { control } from './controllers'
import { brainUp } from './draft'
import { autoscale } from './hpa'
import { kubelets } from './kubelet'
import { watchNodes } from './nodes'
import { schedule } from './scheduler'
import type { Cluster } from './types'

/** Кластер живёт шагами по секунде, привязанными к его часам: один tick на минуту и шестьдесят по секунде дают одно и то же. */
const STEP = 1_000
const HOUR = 3_600_000

/** Контроллеры и планировщик откликаются на любую перемену сразу. */
function settle(c: Cluster) {
  control(c)
  schedule(c)
}

function step(c: Cluster) {
  kubelets(c)
  if (brainUp(c)) {
    watchNodes(c)
    autoscale(c)
    settle(c)
  }
  // События кластер помнит один час.
  if (c.now % 60_000 === 0) c.events = c.events.filter((event) => c.now - event.at < HOUR)
}

/** Продвинуть время. */
export function tick(cluster: Cluster, ms: number): Cluster {
  if (ms <= 0) return cluster
  const c = structuredClone(cluster)
  const until = c.now + ms
  // За час всё, что могло случиться, уже случилось: остальное ожидание можно перепрыгнуть.
  if (ms > 2 * HOUR) {
    run(c, c.now + HOUR)
    c.now = until - HOUR
  }
  run(c, until)
  return c
}

function run(c: Cluster, until: number) {
  for (let next = (Math.floor(c.now / STEP) + 1) * STEP; next <= until; next += STEP) {
    c.now = next
    step(c)
  }
  c.now = until
}

/** Поменять кластер: правка достаётся копии, и контроллеры тут же на неё откликаются. */
export function change(cluster: Cluster, edit: (draft: Cluster) => void): Cluster {
  const c = structuredClone(cluster)
  edit(c)
  if (brainUp(c)) settle(c)
  return c
}
