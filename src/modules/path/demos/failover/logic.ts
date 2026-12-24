/** Что случилось у первого провайдера. Второй в этой картинке всегда здоров. */
export type Fault = 'none' | 'cable' | 'gateway' | 'beyond'

export interface Watch {
  /** Галочка Check Gateway: роутер сам спрашивает ближайший шлюз. */
  checkGateway: boolean
  /** Проверка адреса, который стоит дальше шлюза. */
  checkFar: boolean
}

export interface Outcome {
  /** По какому маршруту роутер отправляет пакеты. */
  route: 1 | 2
  /** Где пакет пропал: у молчащего шлюза или дальше него. null - дошёл. */
  lostAt: 'gateway' | 'beyond' | null
}

/** Выдернутый кабель роутер видит сам. Всё остальное он узнаёт, только если ему велели проверять. */
export function noticed(fault: Fault, { checkGateway, checkFar }: Watch): boolean {
  if (fault === 'cable') return true
  if (fault === 'gateway') return checkGateway || checkFar
  return fault === 'beyond' && checkFar
}

export function outcome(fault: Fault, watch: Watch): Outcome {
  if (noticed(fault, watch)) return { route: 2, lostAt: null }
  return { route: 1, lostAt: fault === 'gateway' || fault === 'beyond' ? fault : null }
}
