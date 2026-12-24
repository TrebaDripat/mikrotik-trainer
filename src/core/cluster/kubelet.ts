import { isAlive, say } from './draft'
import { accessLine, hello, lastWords, programOf, pullError, pullTime, reply, splitImage, type Program } from './images'
import { freeIp, uidOf } from './names'
import { traffic } from './visit'
import type { Cluster, ContainerSpec, KubeEvent, KubeNode, Pod, Probe } from './types'

/** Агент на каждом узле: качает образы, запускает контейнеры, стучится пробами и поднимает упавших. */

const SECOND = 1000
/** Паузы перед новой попыткой растут вдвое и останавливаются на пяти минутах. */
const PAUSES = [10, 20, 40, 80, 160, 300]
const pause = (tries: number) => PAUSES[Math.min(Math.max(tries, 1), PAUSES.length) - 1]! * SECOND
/** Столько надо проработать, чтобы прошлые падения забылись. */
const FORGIVE = 600 * SECOND
/** Программа набирает кэш не сразу: за это число секунд проходит две трети пути. */
const WARM = 240
/** Сколько строк журнала помним. */
const LOG = 60
/** Сколько держится ErrImagePull, прежде чем стать ImagePullBackOff. */
const SHOWN = 3 * SECOND

export function kubelets(c: Cluster) {
  const share = traffic(c)
  for (const node of c.nodes) {
    if (!isAlive(c, node)) continue
    for (const pod of c.pods.filter((item) => item.node === node.name)) {
      const due = c.now >= (pod.nextAt ?? 0)
      if (pod.deletedAt !== null) {
        if (due) c.pods = c.pods.filter((item) => item !== pod)
      } else if (pod.running) work(c, pod, share.get(pod.name) ?? 0)
      else if (due) begin(c, node, pod)
    }
  }
}

const tell = (c: Cluster, pod: Pod, reason: string, message: string, type?: KubeEvent['type']) => say(c, `pod/${pod.name}`, 'kubelet', reason, message, type)

/** Очередная попытка поднять контейнер: сеть, образ, настройки, запуск. */
function begin(c: Cluster, node: KubeNode, pod: Pod) {
  const { image } = pod.spec
  pod.ip ??= freeIp(c, node.name, pod.name)
  node.images ??= []
  if (pod.waiting === 'ErrImagePull') {
    pod.waiting = 'ImagePullBackOff'
    pod.nextAt = c.now + pause(pod.tries ?? 1) - SHOWN
    tell(c, pod, 'BackOff', `Back-off pulling image "${image}"`)
    tell(c, pod, 'Failed', 'Error: ImagePullBackOff', 'Warning')
    return
  }
  // Точный тег второй раз не качают, latest проверяют при каждом запуске.
  const cached = node.images.includes(image) && splitImage(image).tag !== 'latest'
  if (!pod.pulling && !cached) {
    pod.pulling = true
    pod.nextAt = c.now + pullTime(image, node.name)
    tell(c, pod, 'Pulling', `Pulling image "${image}"`)
    return
  }
  if (pod.pulling) {
    pod.pulling = false
    const trouble = pullError(image)
    if (trouble) {
      pod.tries = (pod.tries ?? 0) + 1
      pod.waiting = 'ErrImagePull'
      pod.nextAt = c.now + SHOWN
      tell(c, pod, 'Failed', `Failed to pull image "${image}": ${trouble}`, 'Warning')
      tell(c, pod, 'Failed', 'Error: ErrImagePull', 'Warning')
      return
    }
    if (pod.waiting === 'ImagePullBackOff') pod.tries = 0
    if (!node.images.includes(image)) node.images.push(image)
    const took = `${pullTime(image, node.name) / SECOND}s`
    tell(c, pod, 'Pulled', `Successfully pulled image "${image}" in ${took} (${took} including waiting). Image size: ${programOf(pod.spec)?.size ?? 0} bytes.`)
  } else tell(c, pod, 'Pulled', `Container image "${image}" already present on machine and can be accessed by the pod`)
  create(c, pod)
}
/** Переменные контейнера или строка ошибки, если взять их неоткуда. */
export function environment(c: Cluster, spec: ContainerSpec): Record<string, string> | string {
  const env: Record<string, string> = {}
  const find = (kind: 'ConfigMap' | 'Secret', name: string) => (kind === 'ConfigMap' ? c.configMaps : c.secrets).find((item) => item.name === name)
  for (const { kind, name } of spec.envFrom) {
    const source = find(kind, name)
    if (!source) return `${kind.toLowerCase()} "${name}" not found`
    Object.assign(env, source.data)
  }
  for (const { name, value, from } of spec.env) {
    if (!from) {
      env[name] = value ?? ''
      continue
    }
    const source = find(from.kind, from.name)
    if (!source) return `${from.kind.toLowerCase()} "${from.name}" not found`
    const found = source.data[from.key]
    if (found === undefined) return `couldn't find key ${from.key} in ${from.kind} default/${from.name}`
    env[name] = found
  }
  return env
}

function create(c: Cluster, pod: Pod) {
  const env = environment(c, pod.spec)
  if (typeof env === 'string') {
    // Ждёт настройку и пробует снова: появится - запустится сам.
    pod.waiting = 'CreateContainerConfigError'
    pod.nextAt = c.now + 10 * SECOND
    return tell(c, pod, 'Failed', `Error: ${env}`, 'Warning')
  }
  const program = programOf(pod.spec)
  if (!program) return
  if (pod.startedAt !== null) pod.restarts++
  pod.env = env
  pod.running = true
  pod.waiting = null
  pod.phase = 'Running'
  pod.startedAt = c.now
  pod.booted = false
  pod.fails = { ready: 0, live: 0 }
  pod.cpu = program.cpu[0]
  pod.mem = program.mem[0]
  pod.log = hello(program, c.now)
  // Без пробы под считается готовым сразу, даже если программа ещё поднимается.
  pod.ready = !pod.spec.readiness && !pod.spec.startup
  const first = pod.spec.startup ?? pod.spec.readiness
  pod.nextAt = pod.ready || !first ? null : c.now + firstKnock(first, program)
  tell(c, pod, 'Created', 'Container created')
  tell(c, pod, 'Started', 'Container started')
}

/** Одна секунда жизни контейнера. */
function work(c: Cluster, pod: Pod, rps: number) {
  const program = programOf(pod.spec)
  if (!program) return
  const age = c.now - (pod.startedAt ?? c.now)
  if (age >= SECOND) {
    const missing = program.needs.find((name) => pod.env?.[name] === undefined)
    if (missing) {
      pod.log = [...lastWords(missing)]
      return fall(c, pod, 1, 'Error', `KeyError: '${missing}'`)
    }
    if (program.ends !== null) return fall(c, pod, program.ends, 'Completed', '')
  }
  const { cpu, mem } = pod.spec.limits
  pod.cpu = Math.round(Math.min(cpu ?? Infinity, program.cpu[0] + rps * program.cpu[1]))
  pod.mem = Math.round((pod.mem + (program.mem[1] + rps * program.mem[2] - pod.mem) / WARM) * 100) / 100
  if (mem !== null && pod.mem > mem) {
    // Ядро убивает без предупреждения: журнал обрывается на полуслове.
    pod.log = pod.log.map((line, index) => (index > 0 && index === pod.log.length - 1 ? line.slice(0, 46) : line))
    return fall(c, pod, 137, 'OOMKilled', 'Container exceeded its memory limit')
  }
  if (rps > 0 && pod.ready && c.now % (5 * SECOND) === 0) write(c, pod, program)
  knock(c, pod, program, age)
}

/** Раз в пять секунд в журнал попадает один запрос из потока: все записывать незачем. */
function write(c: Cluster, pod: Pod, program: Program) {
  const count = c.now / (5 * SECOND)
  const path = program.kind === 'api' ? ['/api/products', '/api/products', '/api/orders'][count % 3]! : '/'
  const bad = program.flaky && count % 3 === 0
  const { status, log } = reply(program, path, 'GET', bad)
  pod.log = [...pod.log, ...log, accessLine(program, c.now, path, status)].slice(-LOG)
}

/** Контейнер закончился сам или его убили. Первый раз поднимают сразу, дальше с растущей паузой. */
function fall(c: Cluster, pod: Pod, code: number, reason: NonNullable<Pod['last']>['reason'], message: string) {
  const started = pod.startedAt ?? c.now
  if (c.now - started >= FORGIVE) pod.tries = 0
  pod.tries = (pod.tries ?? 0) + 1
  pod.running = false
  pod.ready = false
  pod.cpu = 0
  pod.mem = 0
  pod.last = { code, reason, at: c.now, message }
  pod.lastStart = started
  pod.previousLog = pod.log
  if (pod.tries === 1) {
    pod.waiting = null
    pod.nextAt = c.now + SECOND
    return
  }
  pod.waiting = 'CrashLoopBackOff'
  pod.nextAt = c.now + pause(pod.tries - 1)
  tell(c, pod, 'BackOff', `Back-off restarting failed container ${pod.spec.name} in pod ${pod.name}_default(${uidOf(pod.name)})`, 'Warning')
}

const firstKnock = (probe: Probe, program: Program) => Math.max(probe.delay, program.boot, 1) * SECOND

/** Ответ на пробу: null - всё хорошо, иначе почему нет. */
function trouble(pod: Pod, program: Program, { path, port }: Probe): string | null {
  const address = `${pod.ip}:${port}`
  if (program.port !== port) return `Get "http://${address}${path}": dial tcp ${address}: connect: connection refused`
  const { status } = reply(program, path)
  return status < 400 ? null : `HTTP probe failed with statuscode: ${status}`
}

function knock(c: Cluster, pod: Pod, program: Program, age: number) {
  const { startup, readiness, liveness } = pod.spec
  const fails = (pod.fails ??= { ready: 0, live: 0 })
  const due = (probe: Probe) => age >= firstKnock(probe, program) && (age - firstKnock(probe, program)) % (Math.max(1, probe.period) * SECOND) === 0
  const kill = (kind: string) => {
    tell(c, pod, 'Killing', `Container ${pod.spec.name} failed ${kind} probe, will be restarted`)
    fall(c, pod, 143, 'Error', `${kind} probe failed`)
  }

  if (startup && !pod.booted) {
    if (!due(startup)) return
    const why = trouble(pod, program, startup)
    if (why) {
      pod.nextAt = c.now + startup.period * SECOND
      tell(c, pod, 'Unhealthy', `Startup probe failed: ${why}`, 'Warning')
      if (++fails.live >= startup.failures) kill('startup')
      return
    }
    pod.booted = true
    fails.live = 0
    if (!readiness) pod.ready = true
  }
  if (readiness && due(readiness)) {
    const why = trouble(pod, program, readiness)
    fails.ready = why ? fails.ready + 1 : 0
    if (why) tell(c, pod, 'Unhealthy', `Readiness probe failed: ${why}`, 'Warning')
    // Готов с первого удачного ответа, а не готов - только после нескольких неудач подряд.
    pod.ready = why ? pod.ready && fails.ready < readiness.failures : true
    pod.nextAt = pod.ready ? null : c.now + readiness.period * SECOND
  }
  if (liveness && due(liveness)) {
    const why = trouble(pod, program, liveness)
    fails.live = why ? fails.live + 1 : 0
    if (why) tell(c, pod, 'Unhealthy', `Liveness probe failed: ${why}`, 'Warning')
    if (fails.live >= liveness.failures) kill('liveness')
  }
}
