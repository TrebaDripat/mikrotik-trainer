/** Дорога на 1500 байт с узким местом: туннель WireGuard по умолчанию берёт пакеты до 1420. */
export const ROAD = 1500
export const TUNNEL = 1420
export const PING = 60
/** Заголовок IP. При дроблении он нужен каждому куску заново. */
const IP_HEADER = 20

export type Kind = 'ping' | 'file'

export interface Setup {
  kind: Kind
  size: number
  /** Галочка «Не дробить» на пакете. */
  whole: boolean
  /** Роутер подправил MSS. */
  mss: boolean
  /** Записка «слишком большой» до отправителя не доходит. */
  noteLost: boolean
}

export interface Outcome {
  result: 'fits' | 'trimmed' | 'shrunk' | 'split' | 'stuck'
  /** Какими кусками пакет едет через туннель. */
  parts: number[]
}

export function drive({ kind, size, whole, mss, noteLost }: Setup): Outcome {
  if (size <= TUNNEL) return { result: 'fits', parts: [size] }
  // MSS - договорённость TCP: файл его слушается, ping нет.
  if (mss && kind === 'file') return { result: 'trimmed', parts: [TUNNEL] }
  // Файл по записке уменьшает пакеты сам, а размер ping задаёт человек.
  if (whole && !noteLost && kind === 'file') return { result: 'shrunk', parts: [TUNNEL] }
  if (whole) return { result: 'stuck', parts: [size] }
  // Куски, кроме последнего, режутся по 8 байт данных.
  const first = Math.floor((TUNNEL - IP_HEADER) / 8) * 8
  return { result: 'split', parts: [first + IP_HEADER, size - first] }
}
