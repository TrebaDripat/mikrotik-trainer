import type { Cluster, Deployment, KubeNode, Pod } from '@/core/cluster'

/** Как читать кластер глазами: состояние пода словом, версия, «Хочу» и «Есть». Только чтение, без экрана. */

/** registry.shop.example/api:1.4.2 -> 1.4.2 */
export const tagOf = (image: string): string => /:([^:/]+)$/.exec(image)?.[1] ?? 'latest'

/** Последний кусок имени: по нему поды различают на глаз. */
export const tailOf = (name: string): string => name.split('-').at(-1)!

/** Слово из колонки STATUS, как его печатает kubectl get pods. */
export function statusOf(pod: Pod): string {
  if (pod.deletedAt !== null) return 'Terminating'
  if (pod.waiting) return pod.waiting
  if (pod.running) return 'Running'
  if (pod.phase === 'Pending') return 'Pending'
  return pod.last?.reason ?? pod.phase
}

/** Готовность, как её показывает kubectl: про молчащий сервер кластер повторяет последнее, что тот успел сказать. */
export const shownReady = (pod: Pod, node: KubeNode | undefined): boolean => (node && !node.ready ? (pod.wasReady ?? pod.ready) : pod.ready)

/** Управляющая часть на месте: без неё просьбы принимать некому. */
export const brainUp = (cluster: Cluster): boolean => cluster.nodes.every((node) => !node.control || !isDark(cluster, node))
/** Сервер выключен или ещё загружается: с него никто не отвечает. */
export const isDark = (cluster: Cluster, node: KubeNode): boolean => !node.up || cluster.now < (node.bootAt ?? 0)

export type Tone = 'ok' | 'bad' | 'wait'
const BROKEN = ['ErrImagePull', 'ImagePullBackOff', 'CrashLoopBackOff', 'CreateContainerConfigError', 'Error', 'OOMKilled', 'Failed']

/** Лампочка: ok - принимает покупателей, bad - сам не поднимется, wait - ещё не готов или уже уходит. */
export function toneOf(pod: Pod, cluster: Cluster): Tone {
  const node = nodeOf(cluster, pod)
  if (node && isDark(cluster, node)) return 'bad'
  const status = statusOf(pod)
  if (BROKEN.includes(status)) return 'bad'
  return status === 'Running' && pod.ready ? 'ok' : 'wait'
}

export const nodeOf = (cluster: Cluster, pod: Pod): KubeNode | undefined => cluster.nodes.find((node) => node.name === pod.node)

/** Поды одного Deployment: хозяин пода - ReplicaSet, а его хозяин - Deployment. */
export function podsOf(cluster: Cluster, deployment: string): Pod[] {
  const sets = new Set(cluster.replicaSets.filter((set) => set.deployment === deployment).map((set) => set.name))
  return cluster.pods.filter((pod) => pod.owner !== null && sets.has(pod.owner))
}

/** О ком картинка говорит «Хочу» и «Есть»: api, а если его нет, то первый, кто есть. */
export const mainDeployment = (cluster: Cluster): Deployment | undefined => cluster.deployments.find((item) => item.name === 'api') ?? cluster.deployments[0]

export interface Balance {
  want: number
  /** Версия, которую просили. */
  tag: string
  /** Сколько копий принимают покупателей. */
  ready: number
  /** Готовые копии по версиям: во время выкатки их две. */
  versions: { tag: string; count: number }[]
  /** Просили ровно то, что есть. */
  even: boolean
}

export function balanceOf(cluster: Cluster, deployment: Deployment): Balance {
  const alive = podsOf(cluster, deployment.name).filter((pod) => pod.ready && pod.deletedAt === null)
  const tag = tagOf(deployment.template.container.image)
  const versions = [...new Set(alive.map((pod) => tagOf(pod.spec.image)))].map((version) => ({ tag: version, count: alive.filter((pod) => tagOf(pod.spec.image) === version).length }))
  return { want: deployment.replicas, tag, ready: alive.length, versions, even: alive.length === deployment.replicas && versions.every((version) => version.tag === tag) }
}

/** Миллиядра, которые серверу уже обещали поды. По ним планировщик решает, есть ли место. */
export const promisedCpu = (cluster: Cluster, node: string): number => cluster.pods.filter((pod) => pod.node === node && pod.phase !== 'Succeeded' && pod.phase !== 'Failed').reduce((sum, pod) => sum + (pod.spec.requests.cpu ?? 0), 0)

export interface PodCommand {
  kind: 'describe' | 'logs'
  line: string
}

/** Чем посмотреть на под поближе. Первая команда полезнее: у незапущенного журнала ещё нет, а с погасшего сервера его не отдадут. */
export function commandsFor(pod: Pod, cluster: Cluster): [PodCommand, PodCommand] {
  const node = nodeOf(cluster, pod)
  const describe: PodCommand = { kind: 'describe', line: `kubectl describe pod ${pod.name}` }
  const fell = !pod.running && pod.restarts > 0
  const logs: PodCommand = { kind: 'logs', line: `kubectl logs ${pod.name}${fell ? ' --previous' : ''}` }
  const reachable = node !== undefined && !isDark(cluster, node)
  const speaks = reachable && ((pod.running && pod.ready) || (fell && pod.last?.reason !== 'OOMKilled'))
  return speaks ? [logs, describe] : [describe, logs]
}

export const CARD_WIDTH = 380
const EDGE = 8
/** Куда поставить карточку пода: сразу под ним, но не за край картинки. В пикселях от её левого верхнего угла. */
export function cardPlace(scene: { left: number; top: number; width: number }, unit: { left: number; bottom: number }): { left: number; top: number } {
  const width = Math.min(CARD_WIDTH, scene.width - EDGE * 2)
  return { left: Math.max(EDGE, Math.min(unit.left - scene.left, scene.width - width - EDGE)), top: unit.bottom - scene.top + 4 }
}

/** Что с подом и почему, простыми словами. Во время поломки этого текста на экране нет. */
export function explainPod(pod: Pod, cluster: Cluster): string {
  const node = nodeOf(cluster, pod)
  const { spec: container, last } = pod
  if (node?.up && isDark(cluster, node)) return `Сервер \`${node.name}\` загружается. Как только он поднимется, контейнер запустят заново.`
  if (node && !node.up) {
    if (node.ready) return `Сервер \`${node.name}\` выключен, но кластер ещё не заметил: он ждёт 50 секунд тишины. Кого отправят сюда, тот останется без ответа.`
    if (pod.deletedAt !== null) return `Замена уже есть на другом сервере. А этот под остаётся в списке: подтвердить, что он остановлен, некому, ведь \`${node.name}\` молчит.`
    return `Сервер \`${node.name}\` молчит. Покупателей сюда уже не шлют, а замену кластер поднимет минут через пять: вдруг сервер вернётся.`
  }
  switch (statusOf(pod)) {
    case 'Terminating':
      return 'Под удаляют. Новых покупателей к нему уже не пускают, а на начатые дела даётся до 30 секунд.'
    case 'Pending': {
      const lacks = /Insufficient (cpu|memory)/.exec(pod.refused ?? '')?.[1]
      if (lacks === 'cpu') return `Под просит \`${container.requests.cpu}m\` процессора, и столько свободного нет ни на одном сервере. Он ждёт, пока место появится.`
      if (lacks === 'memory') return `Под просит \`${container.requests.mem}Mi\` памяти, и столько свободной нет ни на одном сервере. Он ждёт, пока место появится.`
      return pod.refused ? 'Планировщик не нашёл сервера, на который можно поставить этот под.' : 'Под только что создан, планировщик выбирает ему сервер.'
    }
    case 'ContainerCreating':
      return 'Сервер выбран. Сейчас он скачивает образ и запускает контейнер.'
    case 'ErrImagePull':
    case 'ImagePullBackOff':
      return `Сервер не может скачать образ с тегом \`${tagOf(container.image)}\`: в реестре такого нет. Он пробует снова и каждый раз ждёт дольше.`
    case 'CreateContainerConfigError':
      return 'Под просит настройку, которой в кластере нет. Какую именно, написано в конце ответа `describe`.'
    case 'CrashLoopBackOff':
    case 'Error':
    case 'OOMKilled':
    case 'Completed':
      if (last?.reason === 'OOMKilled') return `Программе не хватило памяти: ей разрешено \`${container.limits.mem}Mi\`. Ядро убило её без предупреждения, поэтому в журнале пусто, а код выхода 137.`
      return `Программа запускается и падает, код выхода ${last?.code ?? 1}. Кластер поднимает её снова и с каждым разом ждёт дольше. Почему она упала, написано в журнале прошлой попытки.`
    case 'Running':
      if (!pod.ready) return container.readiness ? `Программа запущена, но на проверку \`${container.readiness.path}\` пока не отвечает. Пока так, покупателей к ней не пускают.` : 'Программа запускается, покупателей к ней пока не пускают.'
      return pod.restarts > 0 ? `Работает и принимает покупателей, но уже падала: перезапусков ${pod.restarts}.` : 'Работает и принимает покупателей.'
    default:
      return 'Под закончил работу.'
  }
}
