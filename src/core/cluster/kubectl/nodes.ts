import type { Result } from '@/core/shell/types'
import { nodeOf, terminate } from '../draft'
import { fnv, suffix } from '../names'
import { change } from '../tick'
import type { Cluster, KubeNode, Pod } from '../types'
import { absent, grid, picker, refuse, reply, waited, waitFor, type Call, type Said } from './call'
import { kindOf } from '../kinds'

/** Узлы: расход, запрет на новые поды, выселение. */

/** Что узел тратит на себя: у управляющего ещё и мозг кластера. */
const OWN = { control: { cpu: 104, mem: 1184 }, plain: { cpu: 41, mem: 632 } }
/** Metrics-server узнаёт о поде не сразу. */
const MEASURED = 15_000

export function top(call: Call): Result {
  const { c, opts, words } = call
  const [what = '', name] = words
  const by = opts.get('--sort-by')
  if (by !== undefined && by !== 'cpu' && by !== 'memory') return refuse(call, 'error: --sort-by accepts only cpu or memory\n')
  const order = <T extends { cpu: number; mem: number }>(list: T[]) => (by ? list.sort((a, b) => (by === 'cpu' ? b.cpu - a.cpu : b.mem - a.mem)) : list)
  if (/^(nodes?|no)$/.test(what)) {
    const nodes = c.nodes.filter((node) => name === undefined || node.name === name)
    if (nodes.length === 0) return refuse(call, absent(kindOf('nodes'), name!))
    const rows = order(nodes.map((node) => ({ node, ...usage(c, node) }))).map(({ node, cpu, mem }) => (node.ready ? [node.name, `${cpu}m`, `${Math.floor((cpu * 100) / node.cpu)}%`, `${mem}Mi`, `${Math.floor((mem * 100) / node.mem)}%`] : [node.name, '<unknown>', '<unknown>', '<unknown>', '<unknown>']))
    return reply(call, { out: grid([['NAME', 'CPU(cores)', 'CPU(%)', 'MEMORY(bytes)', 'MEMORY(%)'], ...rows]) })
  }
  if (!/^(pods?|po)$/.test(what)) return refuse(call, `error: unknown command "${what}" for "kubectl top"\nSee 'kubectl top -h' for help and examples\n`)
  const chosen = picker(opts.get('-l', '--selector'))
  const pods = c.pods.filter((pod) => (name === undefined || pod.name === name) && chosen(pod.labels))
  if (name !== undefined && pods.length === 0) return refuse(call, absent(kindOf('pods'), name))
  if (pods.length === 0) return reply(call, { err: 'No resources found in default namespace.\n' })
  const known = pods.filter((pod) => pod.running && nodeOf(c, pod)?.ready && c.now - (pod.startedAt ?? c.now) >= MEASURED).sort((a, b) => (a.name < b.name ? -1 : 1))
  if (known.length === 0) return refuse(call, 'error: metrics not available yet\n')
  return reply(call, { out: grid([['NAME', 'CPU(cores)', 'MEMORY(bytes)'], ...order(known.map((pod) => ({ name: pod.name, cpu: pod.cpu, mem: pod.mem }))).map((pod) => [pod.name, `${pod.cpu}m`, `${Math.round(pod.mem)}Mi`])]) })
}

export function usage(c: Cluster, node: KubeNode) {
  const own = node.control ? OWN.control : OWN.plain
  const pods = c.pods.filter((pod) => pod.node === node.name && pod.running)
  return { cpu: Math.min(node.cpu, own.cpu + pods.reduce((sum, pod) => sum + pod.cpu, 0)), mem: Math.min(node.mem, own.mem + Math.round(pods.reduce((sum, pod) => sum + pod.mem, 0))) }
}

function nodeIn(call: Call): KubeNode | string {
  const name = call.words[0]?.replace(/^nodes?\//, '')
  if (!name) return `error: USAGE: ${call.ctx.args[0]} NODE [flags]\nSee 'kubectl ${call.ctx.args[0]} -h' for help and examples\n`
  return call.c.nodes.find((node) => node.name === name) ?? absent(kindOf('nodes'), name)
}

/** Запретить или снова разрешить новые поды. Старых это не касается. */
export const cordon = (cordoned: boolean) => (call: Call): Result => {
  const node = nodeIn(call)
  if (typeof node === 'string') return refuse(call, node)
  const word = cordoned ? 'cordoned' : 'uncordoned'
  if (node.cordoned === cordoned) return reply(call, { out: `node/${node.name} already ${word}\n` })
  return reply(call, { c: close(call.c, node.name, cordoned), out: `node/${node.name} ${word}\n` })
}
const close = (c: Cluster, name: string, cordoned: boolean) => change(c, (draft) => void (draft.nodes.find((node) => node.name === name)!.cordoned = cordoned))

/** Служебные поды, которые живут на каждом узле: выселить их нельзя, контроллер тут же вернёт. */
const system = (node: string) => [`kube-flannel/kube-flannel-ds-${suffix(fnv(`flannel ${node}`))}`, `kube-system/kube-proxy-${suffix(fnv(`proxy ${node}`))}`].join(', ')

export function drain(call: Call): Result {
  const { opts } = call
  const node = nodeIn(call)
  if (typeof node === 'string') return refuse(call, node)
  const mine = (pod: Pod) => pod.node === node.name && pod.deletedAt === null
  const start = `node/${node.name} ${node.cordoned ? 'already cordoned' : 'cordoned'}\n`
  const c = close(call.c, node.name, true)
  const loners = c.pods.filter((pod) => mine(pod) && pod.owner === null).map((pod) => `default/${pod.name}`)
  const why = [
    ...(opts.has('--ignore-daemonsets') ? [] : [`cannot delete DaemonSet-managed Pods (use --ignore-daemonsets to ignore): ${system(node.name)}`]),
    ...(loners.length > 0 && !opts.has('--force') ? [`cannot delete Pods that declare no controller (use --force to override): ${loners.join(', ')}`] : []),
  ]
  if (why.length > 0) return reply(call, { c, out: start, err: `error: unable to drain node "${node.name}" due to error: ${why.length > 1 ? `[${why.join(', ')}]` : why[0]}, continuing command...\nThere are pending nodes to be drained:\n ${node.name}\n${why.join('\n')}\n`, code: 1 })

  const names = c.pods.filter(mine).map((pod) => pod.name)
  const evicted = change(c, (draft) => {
    for (const pod of draft.pods.filter(mine)) terminate(draft, pod)
  })
  const left = (now: Cluster) => now.pods.filter((pod) => names.includes(pod.name))
  const done = waitFor(evicted, (now) => left(now).length === 0, 60_000)
  const out = [...names.map((name) => `evicting pod default/${name}\n`), ...names.filter((name) => !left(done).some((pod) => pod.name === name)).map((name) => `pod/${name} evicted\n`)].join('')
  const before: Said[] = [['out', start], ['err', `Warning: ignoring DaemonSet-managed Pods: ${system(node.name)}\n`]]
  if (left(done).length > 0) return reply(call, { c: done, said: [...before, ['out', `${out}^C\nтренажёр: узел молчит, подтвердить остановку некому, и kubectl ждал бы дальше\n`]], code: 1 })
  return reply(call, { c: done, said: [...before, ['out', `${out}node/${node.name} drained\n${waited(done.now - c.now)}`]] })
}
