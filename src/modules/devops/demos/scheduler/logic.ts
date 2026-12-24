/** Планировщик складывает обещания (requests), а не настоящую нагрузку. */
export const NODES = ['shop-2', 'shop-3'] as const
export type NodeName = (typeof NODES)[number]
/** Сколько на узле можно пообещать: тысячные доли ядра и Mi памяти. */
export const ROOM = { cpu: 2000, mem: 4096 }

export type Kind = 'api' | 'worker' | 'report'
/** Что просят поды и сколько процессора берут на деле. */
export const KINDS: Record<Kind, { cpu: number; mem: number; real: number }> = {
  api: { cpu: 500, mem: 512, real: 45 },
  worker: { cpu: 500, mem: 1536, real: 35 },
  report: { cpu: 1000, mem: 1024, real: 300 },
}

export interface Pod {
  id: number
  kind: Kind
  /** null - места не нашлось, под ждёт в Pending. */
  node: NodeName | null
}

/** На двух узлах свободно по половине ядра, а отчёт просит целое: влезть он не может, хотя в сумме хватает. */
export const START: Pod[] = [
  { id: 1, kind: 'api', node: 'shop-2' },
  { id: 2, kind: 'api', node: 'shop-3' },
  { id: 3, kind: 'worker', node: 'shop-2' },
  { id: 4, kind: 'worker', node: 'shop-3' },
  { id: 5, kind: 'api', node: 'shop-2' },
  { id: 6, kind: 'api', node: 'shop-3' },
  { id: 7, kind: 'report', node: null },
]

const sum = (pods: readonly Pod[], node: NodeName, what: 'cpu' | 'mem' | 'real') => pods.reduce((all, pod) => (pod.node === node ? all + KINDS[pod.kind][what] : all), 0)
export const promised = (pods: readonly Pod[], node: NodeName) => ({ cpu: sum(pods, node, 'cpu'), mem: sum(pods, node, 'mem') })
/** Сколько процессора занято на деле, %. */
export const busy = (pods: readonly Pod[], node: NodeName) => Math.round((sum(pods, node, 'real') / ROOM.cpu) * 100)
export const waiting = (pods: readonly Pod[]) => pods.filter((pod) => pod.node === null)

/** Чего не хватает узлу для такого пода - словами планировщика. */
export function lacks(pods: readonly Pod[], node: NodeName, kind: Kind): string[] {
  const { cpu, mem } = promised(pods, node)
  const short: string[] = []
  if (cpu + KINDS[kind].cpu > ROOM.cpu) short.push('Insufficient cpu')
  if (mem + KINDS[kind].mem > ROOM.mem) short.push('Insufficient memory')
  return short
}

/** Из подходящих узлов берут тот, где обещано меньше. */
function choose(pods: readonly Pod[], kind: Kind): NodeName | null {
  const full = (node: NodeName) => promised(pods, node).cpu / ROOM.cpu + promised(pods, node).mem / ROOM.mem
  return NODES.filter((node) => lacks(pods, node, kind).length === 0).reduce<NodeName | null>((best, node) => (best === null || full(node) < full(best) ? node : best), null)
}

/** Кто ждёт, пробует встать снова, старшие первыми. Стоящих никто не двигает. */
export const settle = (pods: Pod[]): Pod[] => pods.reduce((all, { id, kind, node }) => (node ? all : all.map((pod) => (pod.id === id ? { ...pod, node: choose(all, kind) } : pod))), pods)

export const add = (pods: Pod[], kind: Kind): Pod[] => settle([...pods, { id: Math.max(0, ...pods.map((pod) => pod.id)) + 1, kind, node: null }])
export const drop = (pods: Pod[], id: number): Pod[] => settle(pods.filter((pod) => pod.id !== id))

/** Строка события FailedScheduling: всего узлов, причины со счётчиками по алфавиту. Третий узел управляющий. */
export function message(pods: readonly Pod[], kind: Kind): string {
  const reasons = new Map([['node(s) had untolerated taint(s)', 1]])
  for (const lack of NODES.flatMap((node) => lacks(pods, node, kind))) reasons.set(lack, (reasons.get(lack) ?? 0) + 1)
  const parts = [...reasons].map(([reason, count]) => `${count} ${reason}`).sort()
  return `0/3 nodes are available: ${parts.join(', ')}.`
}

export function told(pods: readonly Pod[]): string {
  const [first] = waiting(pods)
  if (!first) {
    const last = pods.at(-1)
    if (!last) return 'Узлы пустые. Поставь первый под.'
    return `Место нашлось всем. Последним встал \`${last.kind}\` на \`${last.node}\`: из подходящих узлов берут тот, где обещано меньше.`
  }
  const { cpu, mem } = KINDS[first.kind]
  const short = NODES.map((node) => lacks(pods, node, first.kind))
  const spare = NODES.map((node) => ROOM.cpu - promised(pods, node).cpu)
  const real = `На деле процессор занят на ${NODES.map((node) => `${busy(pods, node)}\u00a0%`).join(' и ')}, но место считают по обещаниям.`
  if (short.every((lack) => lack.includes('Insufficient cpu'))) {
    if (spare[0]! + spare[1]! >= cpu) return `\`${first.kind}\` просит ${cpu}m, а свободно по ${spare.map((left) => `${left}m`).join(' и ')}. Вместе хватило бы, но под не режут пополам. ${real}`
    return `\`${first.kind}\` просит ${cpu}m, а столько процессора уже никому не пообещать. ${real}`
  }
  if (short.every((lack) => lack.includes('Insufficient memory'))) return `\`${first.kind}\` просит ${mem}Mi памяти, и ни на одном узле столько не свободно. Процессор ещё есть, но нужно и то и другое сразу.`
  return `На одном узле \`${first.kind}\` не хватает процессора, на другом памяти. Подходит только узел, где есть и то и другое.`
}
