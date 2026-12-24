import { randomFrom } from '@/shared/random'

/** Письмо, разрезанное на восемь кусков: по дыре сразу видно, что пропало. */
export const PIECES = ['Встреча', 'завтра', 'в', 'десять,', 'возьмите', 'с собой', 'два', 'договора'] as const

export interface Sending {
  /** С какой попытки дошёл каждый кусок по TCP: 1 - сразу. */
  tcp: number[]
  /** Дошёл ли кусок по UDP: попытка всего одна. */
  udp: boolean[]
}

/**
 * Одна и та же дорога для обоих: первая попытка TCP теряет ровно те куски, которых не досчитается UDP.
 * Случайность от зерна, поэтому при том же зерне и тех же потерях картина повторяется.
 */
export function send(lossPercent: number, seed: number): Sending {
  const tcp = PIECES.map((_, index) => {
    const random = randomFrom(seed * 100 + index)
    let attempt = 1
    while (random() * 100 < lossPercent) attempt++
    return attempt
  })
  return { tcp, udp: tcp.map((attempt) => attempt === 1) }
}

/** Сколько кусков пришлось послать ещё раз. */
export const resent = ({ tcp }: Sending) => tcp.reduce((sum, attempt) => sum + attempt - 1, 0)
/** Сколько раз отправитель ждал ответа: пока не дойдёт самый невезучий кусок. */
export const rounds = ({ tcp }: Sending) => Math.max(...tcp)
export const holes = ({ udp }: Sending) => udp.filter((arrived) => !arrived).length
