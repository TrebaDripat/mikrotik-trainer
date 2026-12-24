import { visitKube, type Cluster, type KubeVisit } from '@/core/cluster'

/** Что получают покупатели: один запрос, доля ошибок и счёт за последнюю минуту. */

/** Покупатели на картинке открывают каталог. */
const PAGE = '/api/products'
/** Столько запросов хватает, чтобы заметить и каждый третий плохой, и один больной под из шести. */
const SAMPLE = 36
const MINUTE = 60_000

/** Запрос номер turn: кластер тот же, а под Service выбирает следующий. */
export const ask = (cluster: Cluster, turn: number): KubeVisit => visitKube({ ...cluster, seq: cluster.seq + turn }, PAGE)

/** Несколько покупателей подряд. */
export const crowd = (cluster: Cluster): KubeVisit[] => Array.from({ length: SAMPLE }, (_, turn) => ask(cluster, turn))

/** Доля неудачных ответов прямо сейчас, от 0 до 1. */
export const badShare = (cluster: Cluster): number => crowd(cluster).filter((visit) => visit.status !== 200).length / SAMPLE

export interface Slice {
  /** Начало и конец отрезка по часам кластера. */
  from: number
  at: number
  total: number
  bad: number
}

function slice(cluster: Cluster, from: number, share: number): Slice {
  const total = (cluster.load * (cluster.now - from)) / 1000
  return { from, at: cluster.now, total, bad: total * share }
}

/** Целая минута такой же жизни, как сейчас: задание начинается не с пустого счётчика. */
export const wholeMinute = (cluster: Cluster): Slice[] => [slice(cluster, cluster.now - MINUTE, badShare(cluster))]

/** От отрезка остаётся то, что моложе минуты. */
function trim(item: Slice, start: number): Slice[] {
  if (item.at <= start) return []
  if (item.from >= start) return [item]
  const rest = (item.at - start) / (item.at - item.from)
  return [{ from: start, at: item.at, total: item.total * rest, bad: item.bad * rest }]
}

/** Прошло время: добавить новый отрезок и забыть всё, что старше минуты. Команда могла промотать время и на полчаса. */
export function addSlice(minute: Slice[], cluster: Cluster): Slice[] {
  const last = minute.at(-1)
  if (!last || cluster.now < last.at) return wholeMinute(cluster)
  if (cluster.now === last.at) return minute
  return [...minute, slice(cluster, last.at, badShare(cluster))].flatMap((item) => trim(item, cluster.now - MINUTE))
}

export const sumOf = (minute: Slice[]) => ({ total: Math.round(minute.reduce((sum, item) => sum + item.total, 0)), bad: Math.round(minute.reduce((sum, item) => sum + item.bad, 0)) })
