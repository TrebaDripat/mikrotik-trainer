/** Память сервера, МБ: программы, кэш и пустое место. Числа программ те же, что у учебного сервера. */
export const TOTAL = 3915
/** Ядро и мелкие службы. */
export const SYSTEM = 432
/** Столько ядро держит пустым для себя: до нуля свободное место не доходит. */
const SPARE = 90

export interface Prog {
  pid: number
  /** Имя для людей. */
  title: string
  /** Имя в списке процессов и в журнале ядра. */
  comm: string
  mem: number
  /** Запущена учеником: её можно остановить. */
  guest?: true
}

export const SHOP_PROGS: readonly Prog[] = [
  { pid: 814, title: 'postgres', comm: 'postgres', mem: 164 },
  { pid: 815, title: 'api', comm: 'python3', mem: 86 },
  { pid: 816, title: 'worker', comm: 'python3', mem: 48 },
]
export const OFFERS: readonly Omit<Prog, 'pid' | 'guest'>[] = [
  { title: 'Выгрузка заказов', comm: 'python3', mem: 900 },
  { title: 'Сборка витрины', comm: 'node', mem: 1100 },
  { title: 'Сжатие фото', comm: 'convert', mem: 800 },
]

export type Event =
  | { kind: 'start' }
  /** gave - сколько памяти отдал кэш. */
  | { kind: 'launched'; title: string; gave: number }
  | { kind: 'killed'; asked: string; victim: Prog; self: boolean }
  | { kind: 'stopped'; title: string }

export interface Memory {
  progs: Prog[]
  cache: number
  nextPid: number
  event: Event
}
export const START: Memory = { progs: [...SHOP_PROGS], cache: 2950, nextPid: 2341, event: { kind: 'start' } }

export const usedOf = ({ progs }: Pick<Memory, 'progs'>) => SYSTEM + progs.reduce((sum, { mem }) => sum + mem, 0)
/** available: столько получит новая программа. Кэш сюда входит, потому что его отдадут по первой просьбе. */
export const availableOf = (memory: Pick<Memory, 'progs'>) => TOTAL - usedOf(memory)
export const freeOf = (memory: Pick<Memory, 'progs' | 'cache'>) => availableOf(memory) - memory.cache

/** Самая большая программа. Из равных ядро берёт ту, что моложе. */
const biggest = (progs: Prog[]) => progs.reduce((worst, prog) => (prog.mem >= worst.mem ? prog : worst))

export function launch(memory: Memory, offer: Omit<Prog, 'pid' | 'guest'>): Memory {
  const fresh: Prog = { ...offer, pid: memory.nextPid, guest: true }
  let progs = [...memory.progs, fresh]
  let victim: Prog | null = null
  while (availableOf({ progs }) < SPARE) {
    victim = biggest(progs)
    const { pid } = victim
    progs = progs.filter((prog) => prog.pid !== pid)
  }
  const cache = Math.min(memory.cache, availableOf({ progs }) - SPARE)
  // Пока память искали, кэш выжали досуха: после смерти программы он начинает с нуля.
  if (victim) return { progs, cache: Math.min(cache, SPARE), nextPid: memory.nextPid + 1, event: { kind: 'killed', asked: offer.title, victim, self: victim.pid === fresh.pid } }
  return { progs, cache, nextPid: memory.nextPid + 1, event: { kind: 'launched', title: offer.title, gave: memory.cache - cache } }
}

export function stop(memory: Memory, pid: number): Memory {
  const prog = memory.progs.find((item) => item.pid === pid)
  return prog ? { ...memory, progs: memory.progs.filter((item) => item !== prog), event: { kind: 'stopped', title: prog.title } } : memory
}

/** Как у free -h: 730Mi, 3.1Gi. */
export const mebi = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)}Gi` : `${Math.round(mb)}Mi`)
/** По-русски: 900 МБ, 1,1 ГБ. */
export const size = (mb: number) => (mb >= 1000 ? `${(mb / 1000).toFixed(1).replace('.', ',')} ГБ` : `${Math.round(mb)} МБ`)

/** Строка журнала ядра, начало: дальше идут ещё несколько чисел. */
export const kernelLine = ({ pid, comm, mem }: Prog) => `kernel: Out of memory: Killed process ${pid} (${comm}) total-vm:${Math.round(mem * 1.4) * 1024}kB, anon-rss:${mem * 1024}kB, …`

export function told(memory: Memory): string {
  const { event, cache } = memory
  switch (event.kind) {
    case 'start':
      return `Свободно всего ${size(freeOf(memory))}, а беды нет: почти три гигабайта занял кэш, и он подвинется по первой просьбе. Запусти что-нибудь.`
    case 'launched':
      if (cache < 600) return `Памяти хватило, но кэша осталось ${size(cache)}. Файлы, которые раньше брались из памяти, снова читают с диска, и сервер еле шевелится. Ещё одна большая программа сюда не войдёт.`
      return `Программе «${event.title}» нужное место нашлось: ${size(event.gave)} отдал кэш. Свободного почти не осталось, но никто не пострадал.`
    case 'killed':
      if (event.self) return `Места не осталось, и самой большой оказалась сама новая программа. Ядро убило её посреди работы. Сохранить она ничего не успела.`
      return `Памяти попросила программа «${event.asked}», а умерла «${event.victim.title}»: ядро убивает самую большую, а не последнюю. В её собственном журнале об этом ни слова.`
    case 'stopped':
      return `Программа «${event.title}» получила просьбу, закончила дела и вышла. Память вернулась сразу. Пустой она пробудет недолго: её снова займёт кэш.`
  }
}
