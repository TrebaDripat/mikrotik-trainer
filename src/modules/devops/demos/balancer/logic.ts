/** Балансировщик и три сервера: покупатели приходят по одному в секунду, запросы раздаются по кругу. */
export const SERVERS = [
  { name: 'shop-1', ip: '10.0.0.11' },
  { name: 'shop-2', ip: '10.0.0.12' },
  { name: 'shop-3', ip: '10.0.0.13' },
] as const

export const CUSTOMERS = 18
/** Как часто балансировщик спрашивает серверы о здоровье, в секундах. */
export const CHECK_EVERY = 5

export interface State {
  /** Больной сервер запущен и отвечает, но на всё кодом 500. */
  sick: readonly boolean[]
  /** Включена ли проверка здоровья. */
  check: boolean
}

export interface Served {
  /** Номер сервера с нуля. null - балансировщику некому отдать запрос. */
  server: number | null
  ok: boolean
}

/** Кто кому достался. Болезнь начинается в первую секунду, замечают её на первой же проверке. */
export function serve({ sick, check }: State): Served[] {
  let turn = 0
  return Array.from({ length: CUSTOMERS }, (_, index) => {
    const noticed = check && index >= CHECK_EVERY
    for (let step = 0; step < SERVERS.length; step++) {
      const server = (turn + step) % SERVERS.length
      if (noticed && sick[server]) continue
      turn = server + 1
      return { server, ok: !sick[server] }
    }
    return { server: null, ok: false }
  })
}

export const errorsIn = (served: Served[]) => served.filter(({ ok }) => !ok).length
export const loadOf = (served: Served[], server: number) => served.filter((item) => item.server === server).length

export function told(state: State): string {
  const errors = errorsIn(serve(state))
  const names = SERVERS.filter((_, index) => state.sick[index]).map(({ name }) => `\`${name}\``)
  if (names.length === 0) return `Все здоровы. Запросы идут по кругу, каждому по ${CUSTOMERS / SERVERS.length}. Сломай один сервер и посмотри, что изменится.`
  if (names.length === SERVERS.length)
    return state.check
      ? 'Проверка вывела из очереди всех, и отдавать некому: ошибкой отвечает уже сам балансировщик. Он прячет поломку одного сервера, а не всех сразу.'
      : 'Больны все, и ошибку видит каждый. Раздавать нечего, надо чинить.'
  if (!state.check) return `Ошибок ${errors} из ${CUSTOMERS}. ${names.join(' и ')} ${names.length === 1 ? 'отвечает' : 'отвечают'}, пусть и ошибкой, поэтому балансировщик шлёт туда людей и дальше. Включи проверку здоровья.`
  return `Ошибок всего ${errors}. На пятой секунде проверка заметила беду, и очередь пошла мимо ${names.join(' и ')}. ${names.length === 1 ? 'Зато оставшимся тяжелее: каждому теперь в полтора раза больше.' : 'Теперь всё везёт один сервер, ему досталось втрое больше.'}`
}
