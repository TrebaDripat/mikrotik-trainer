import { plural } from '@/shared/plural'

/**
 * Примечание к заказу переезжает из колонки comment в колонку note, а магазин работает.
 * Программу можно вернуть на прошлую версию, базу нельзя: картинка считает, кто с такой базой выживет.
 */
export type Column = 'comment' | 'note'
export type WayId = 'rename' | 'steps'
export type Move = 'add' | 'fill' | 'drop' | 'deploy' | 'rollback'

export interface Program {
  version: string
  reads: Column
  writes: readonly Column[]
}
export interface Order {
  id: number
  comment: string | null
  note: string | null
}
export interface World {
  way: WayId
  /** Номер версии, которая сейчас обслуживает покупателей. */
  live: number
  columns: readonly Column[]
  orders: readonly Order[]
}

export const PROGRAMS: Record<WayId, readonly Program[]> = {
  rename: [
    { version: '1.4.2', reads: 'comment', writes: ['comment'] },
    { version: '1.5.0', reads: 'note', writes: ['note'] },
  ],
  steps: [
    { version: '1.4.2', reads: 'comment', writes: ['comment'] },
    { version: '1.5.0', reads: 'comment', writes: ['comment', 'note'] },
    { version: '1.6.0', reads: 'note', writes: ['comment', 'note'] },
    { version: '1.7.0', reads: 'note', writes: ['note'] },
  ],
}

/** fine - работает; blind - работает, но часть примечаний не видит; broken - база отвечает ошибкой. */
export type Health = { state: 'fine' } | { state: 'blind'; lost: number } | { state: 'broken'; error: string }

export function health({ reads, writes }: Program, { columns, orders }: World): Health {
  if (!columns.includes(reads)) return { state: 'broken', error: `column "${reads}" does not exist` }
  const lacks = writes.find((column) => !columns.includes(column))
  if (lacks) return { state: 'broken', error: `column "${lacks}" of relation "orders" does not exist` }
  const lost = orders.filter((order) => order[reads] === null).length
  return lost > 0 ? { state: 'blind', lost } : { state: 'fine' }
}

export const liveProgram = (world: World): Program => PROGRAMS[world.way][world.live]!

const ASKS = ['позвоните за час', 'это подарок', 'домофон сломан', 'оставьте у двери', 'не звоните, спит кот']

/** Покупатель оформил заказ: работающая версия пишет примечание туда, куда умеет. Сломанная заказ теряет. */
function arrive(world: World): World {
  const program = liveProgram(world)
  if (health(program, world).state === 'broken') return world
  const id = world.orders.at(-1)!.id + 1
  const put = (column: Column) => (program.writes.includes(column) ? ASKS[id % ASKS.length]! : null)
  return { ...world, orders: [...world.orders, { id, comment: put('comment'), note: put('note') }] }
}

const OLD: Order[] = [2047, 2048].map((id) => ({ id, comment: ASKS[id % ASKS.length]!, note: null }))

export const START: Record<WayId, World> = {
  /** Беда уже случилась: колонку переименовали, новую версию выкатили. */
  rename: arrive({ way: 'rename', live: 1, columns: ['note'], orders: OLD.map(({ id, comment }) => ({ id, comment: null, note: comment })) }),
  steps: { way: 'steps', live: 0, columns: ['comment'], orders: OLD },
}

export function allowed({ way, live, columns, orders }: World): Move[] {
  const moves: Move[] = []
  if (way === 'steps') {
    if (!columns.includes('note')) moves.push('add')
    else if (orders.some((order) => order.note === null && order.comment !== null)) moves.push('fill')
    if (columns.includes('comment')) moves.push('drop')
  }
  if (live < PROGRAMS[way].length - 1) moves.push('deploy')
  if (live > 0) moves.push('rollback')
  return moves
}

/** Шаг ученика, а за ним один свежий заказ: по нему видно, что пишет работающая версия. */
export function play(world: World, move: Move): World {
  const { columns, orders, live } = world
  switch (move) {
    case 'add':
      return arrive({ ...world, columns: [...columns, 'note'] })
    case 'fill':
      return arrive({ ...world, orders: orders.map((order) => ({ ...order, note: order.note ?? order.comment })) })
    case 'drop':
      return arrive({ ...world, columns: columns.filter((column) => column !== 'comment'), orders: orders.map((order) => ({ ...order, comment: null })) })
    case 'deploy':
      return arrive({ ...world, live: live + 1 })
    case 'rollback':
      return arrive({ ...world, live: live - 1 })
  }
}

/** Что сделать дальше, если идти по верному пути. null - путь пройден или уже ничего не спасти. */
export function advice(world: World): Move | null {
  const { way, live, columns } = world
  if (way === 'rename') return live === 1 ? 'rollback' : 'deploy'
  if (!columns.includes('note')) return columns.includes('comment') ? 'add' : null
  if (!columns.includes('comment')) return live < 3 ? 'deploy' : null
  if (live === 0) return 'deploy'
  if (allowed(world).includes('fill') && live < 3) return 'fill'
  return live < 3 ? 'deploy' : 'drop'
}

/** Прошлая версия и то, выживет ли она с нынешней базой. null - откатываться не с чего. */
export function wayBack(world: World): { version: string; health: Health } | null {
  const before = PROGRAMS[world.way][world.live - 1]
  return before ? { version: before.version, health: health(before, world) } : null
}

export const without = (count: number) => `у ${count} ${plural(count, 'заказа', 'заказов', 'заказов')}`

/** Что только что произошло и почему. */
export function told(world: World, move: Move | null): string {
  const { version, reads } = liveProgram(world)
  const now = health(liveProgram(world), world)
  const broken = now.state === 'broken'

  if (world.way === 'rename') {
    if (move === 'rollback') return 'Откатились, и магазин лёг целиком: 1.4.2 ищет `comment`, а такой колонки нет. Программу вернули, база осталась новой.'
    if (move === 'deploy') return 'Снова 1.5.0, магазин ожил. Но дороги назад нет: найдут в ней ошибку, и чинить придётся на ходу.'
    return 'Колонку `comment` одним махом переименовали в `note` и выкатили 1.5.0. Ей хорошо, а копии 1.4.2, которые ещё не заменили, падают. Попробуй откатиться.'
  }

  switch (move) {
    case null:
      return 'Примечание к заказу лежит в `comment`, а жить должно в `note`. Покупатели переезда заметить не должны. Начни с базы: добавь колонку.'
    case 'add':
      if (broken) return `Новая колонка появилась, но ${version} нужна старая, а её удалили. Примечания вернёт только копия базы.`
      return world.live === 0 ? 'Колонка `note` появилась, пока пустая. 1.4.2 о ней не знает и работает как раньше: новое в базе старой программе не мешает.' : `Колонка появилась, и ${version} ожила. Поэтому сначала меняют базу, а программу потом.`
    case 'fill':
      return world.live === 0
        ? 'Рано. 1.4.2 по-прежнему пишет только в `comment`, и у свежего заказа `note` опять пустая. Переносят, когда программа уже пишет в обе колонки.'
        : `Старые заказы переписаны в новую колонку, а свежие ${version} пишет туда сама. Теперь \`note\` есть у всех.`
    case 'drop': {
      const { lost } = now.state === 'blind' ? now : { lost: 0 }
      if (!world.columns.includes('note')) return 'Удалили единственную колонку с примечаниями. Прочитать их не может ни одна версия, и вернуть их можно только из копии базы.'
      if (broken) return `Колонку удалили, а ${version} она ещё нужна. Откат не поможет: прошлым версиям она нужна тоже. Остаётся только вперёд.`
      return `Старой колонки больше нет, и работает одна 1.7.0. Откатиться уже некуда, поэтому удаляют последним и не в тот же день.${lost ? ` А примечания ${without(lost)} стёрты: их не перенесли.` : ''}`
    }
    case 'rollback':
      if (broken) return `Откатились на ${version}, а ей нужна колонка, которой в базе нет. Такой откат не спасает.`
      if (now.state === 'blind') return `Откатились на ${version}. Магазин работает, но ${without(now.lost)} примечание не видно: в \`${reads}\` его нет.`
      return `Откатились на ${version}, и покупатели ничего не заметили: всё, что ей нужно, в базе есть.`
    case 'deploy':
      if (broken) return `${version} ищет колонку, которой в базе нет. ${world.columns.includes('comment') ? 'Откатись или добавь колонку: сначала меняют базу, программу потом.' : 'Старую колонку удалили слишком рано.'}`
      if (now.state === 'blind' && reads === 'comment') return `${version} читает \`comment\`, а ${without(now.lost)} там пусто: их приняла 1.7.0 и писала только в \`note\`.`
      if (now.state === 'blind') return `${version} читает \`${reads}\`, а ${without(now.lost)} она пустая. Ошибки в журнале нет, просто курьер не увидит просьбу. Старые строки надо было перенести.`
      if (!world.columns.includes('comment')) return `${version} старую колонку не ищет, и магазин ожил.`
      return [
        '',
        '1.5.0 пишет примечание в обе колонки, а читает пока старую. Вернёшься на 1.4.2, и она найдёт всё на месте.',
        '1.6.0 читает уже новую колонку, но пишет в обе. Поэтому дорога на 1.5.0 открыта.',
        '1.7.0 старую колонку не трогает. На 1.6.0 вернуться можно, а на две версии назад уже нет: у свежих заказов `comment` пустой.',
      ][world.live]!
  }
}
