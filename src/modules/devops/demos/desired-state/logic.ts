/** «Хочу» и «есть»: кластер сравнивает их по кругу и сам убирает разницу. */
export const NODES = ['shop-2', 'shop-3'] as const
export type NodeName = (typeof NODES)[number]
export type PodState = 'Running' | 'ContainerCreating' | 'Terminating'

export interface Pod {
  /** Хвост имени: api-6d5f9c7b48-<tail>. */
  tail: string
  node: NodeName
  state: PodState
}

export interface World {
  want: number
  pods: Pod[]
  /** Работает ли controller-manager: сравнивает именно он. */
  watching: boolean
  /** Кто встал последним: о нём говорит подпись. */
  newest: string | null
  /** Сколько имён уже роздано. */
  made: number
}

export const MAX = 6
/** Как у настоящих подов: без гласных и без 0, 1 и 3, чтобы из букв случайно не сложилось слово. */
const TAILS = ['8xk2p', 'q7m5z', 'lb9tw', 'n4x8h', 't2r6w', '5vd9k', 'hj7c4', 'z8w2m', 'c6p5x', 'r9k4t', '4gq7b', 'm2z6n', 'w5t8j', 'xk9d2', 'f7h4v', 'j6r2q']

export const START: World = {
  want: 3,
  pods: [
    { tail: '8xk2p', node: 'shop-2', state: 'Running' },
    { tail: 'q7m5z', node: 'shop-3', state: 'Running' },
    { tail: 'lb9tw', node: 'shop-2', state: 'Running' },
  ],
  watching: true,
  newest: null,
  made: 3,
}

export const have = ({ pods }: World) => pods.filter((pod) => pod.state === 'Running').length

/** Делать больше нечего: все копии при деле, и разницы нет или сравнивать её некому. */
export const settled = ({ want, pods, watching }: World) => pods.every((pod) => pod.state === 'Running') && (!watching || pods.length === want)

export const setWant = (world: World, want: number): World => ({ ...world, want: Math.min(MAX, Math.max(0, want)), newest: null })
export const setWatching = (world: World, watching: boolean): World => ({ ...world, watching, newest: null })
export const remove = (world: World, tail: string): World => ({ ...world, newest: null, pods: world.pods.map((pod) => (pod.tail === tail ? { ...pod, state: 'Terminating' } : pod)) })

/** Новая копия: свободное имя и узел, где подов меньше. */
function add(world: World): World {
  let { made } = world
  const taken = (name: string) => world.pods.some((pod) => pod.tail === name)
  while (taken(TAILS[made % TAILS.length]!)) made++
  const tail = TAILS[made % TAILS.length]!
  const on = (node: NodeName) => world.pods.filter((pod) => pod.node === node).length
  const node = NODES.reduce((best, name) => (on(name) < on(best) ? name : best))
  return { ...world, made: made + 1, newest: tail, pods: [...world.pods, { tail, node, state: 'ContainerCreating' }] }
}

/** Один круг сравнения. Удалённые уходят, созданные запускаются, а разницу убирают, только если есть кому. */
export function step(world: World): World {
  const pods = world.pods.filter((pod) => pod.state !== 'Terminating').map((pod): Pod => ({ ...pod, state: 'Running' }))
  let next: World = { ...world, pods }
  if (!world.watching) return next
  if (pods.length > world.want) return { ...next, pods: pods.map((pod, index) => (index >= world.want ? { ...pod, state: 'Terminating' } : pod)) }
  while (next.pods.length < world.want) next = add(next)
  return next
}

export function told(world: World): string {
  const { want, watching, newest } = world
  const now = have(world)
  const gap = `Хочу ${want}, есть ${now}.`
  if (!watching) {
    if (now < want) return `${gap} Разница есть, а заметить её некому. Команды кластер принимает, живые копии работают, но замены не будет.`
    if (now > want) return `${gap} Приказ записан, а исполнить его некому: лишние копии работают дальше.`
    return `${gap} Пока сходится. Удали копию и посмотри, что будет, когда сравнивать некому.`
  }
  if (now < want) return `${gap} Кластер увидел разницу и ставит недостающее. Команды от человека он не ждёт.`
  if (now > want) return `${gap} Лишнее кластер тоже убирает сам.`
  if (want === 0) return `${gap} Так программу выключают: описание остаётся, копий нет.`
  if (newest) return `${gap} Последним встал \`${newest}\`. Это не прежняя копия, а новый под: своё имя и свой адрес.`
  return `${gap} Делать нечего, но сравнивать кластер не перестаёт. Удали любую копию.`
}
