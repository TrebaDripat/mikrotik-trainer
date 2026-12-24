import { SHOP } from '@/core/shell/shop'
import { plural } from '@/shared/plural'

/** База в контейнере: где лежат новые заказы и что с ними станет, когда контейнер заменят. */
export interface State {
  /** Живой контейнер. inside - заказы, записанные внутри него; с томом там пусто. */
  box: { number: number; volume: boolean; inside: number[] } | null
  /** Заказы в томе db-data. null - такого тома ещё не заводили. */
  volume: number[] | null
  /** Заказы, о которых новая база не знает. */
  lost: number[]
  /** Сколько новых заказов уже оформили и сколько контейнеров запускали. */
  orders: number
  boxes: number
  last: 'start' | 'order' | 'restart' | 'remove' | 'run'
  /** Сколько заказов ушло при последнем удалении. */
  gone: number
}

const FIRST = SHOP.orders + 1
/** Обновлять базу ещё не пробовали: тома нет, и никто этого пока не заметил. */
export const START: State = { box: { number: 1, volume: false, inside: [FIRST, FIRST + 1] }, volume: null, lost: [], orders: 2, boxes: 1, last: 'start', gone: 0 }

export function order(state: State): State {
  const { box } = state
  if (!box) return state
  const id = FIRST + state.orders
  const next: State = { ...state, orders: state.orders + 1, last: 'order' }
  return box.volume ? { ...next, volume: [...(state.volume ?? []), id] } : { ...next, box: { ...box, inside: [...box.inside, id] } }
}

export const restart = (state: State): State => ({ ...state, last: 'restart' })

export function remove(state: State): State {
  const { box } = state
  return box ? { ...state, box: null, lost: [...state.lost, ...box.inside], last: 'remove', gone: box.inside.length } : state
}

/** Том называют при запуске: подключить его к уже работающему контейнеру нельзя. */
export const run = (state: State, volume: boolean): State => ({
  ...state,
  box: { number: state.boxes + 1, volume, inside: [] },
  volume: volume ? (state.volume ?? []) : state.volume,
  boxes: state.boxes + 1,
  last: 'run',
})

/** Что увидит Марина в списке заказов. null - базы нет, список не открывается. */
export const seen = ({ box, volume }: State): number[] | null => (box ? (box.volume ? (volume ?? []) : box.inside) : null)

/** Что набрали в терминале. null - последним был покупатель, а не админ. */
export function command({ box, last }: State): string | null {
  if (last === 'order') return null
  if (last === 'restart') return 'docker restart db'
  if (last === 'remove') return 'docker rm -f db'
  return `docker run -d --name db --env-file .env.db ${box?.volume ? '-v db-data:/var/lib/postgresql ' : ''}postgres:18`
}

const count = (number: number) => `${number} ${plural(number, 'заказ', 'заказа', 'заказов')}`

export function told(state: State): string {
  const { box, volume, lost, last, gone } = state
  const kept = volume?.length ?? 0
  switch (last) {
    case 'start':
      return 'База работает без тома, оба новых заказа записаны внутри контейнера. Попробуй обновить её так, как это делают в жизни: удали контейнер и запусти новый.'
    case 'order':
      return box?.volume ? 'Заказ лёг в том. Контейнер с ним работает, но у себя его не держит.' : 'Заказ записан внутри контейнера и проживёт ровно столько же, сколько он.'
    case 'restart':
      return 'Контейнер тот же самый, поэтому всё на месте. Остановка и перезапуск ничего не стирают.'
    case 'remove':
      if (gone > 0) return `Контейнера нет, а с ним ушло и то, что было внутри: ${count(gone)}. У образа postgres тут есть поблажка, о ней под картинкой.`
      return kept > 0 ? 'Контейнера нет, а том лежит на сервере и ждёт следующего. Заказы целы.' : 'Контейнера нет. Терять было нечего: внутри ещё ничего не записали.'
    case 'run':
      if (!box?.volume) return kept > 0 ? 'Том с заказами лежит рядом, но при запуске его не назвали. Новая база о нём не знает и начала с пустого листа.' : 'Новый контейнер начал с пустого листа. Ошибок нет, просто заказов тоже нет.'
      if (kept > 0) return `Новый контейнер подключился к старому тому и видит всё, что там лежит: ${count(kept)}.`
      return lost.length > 0 ? 'Том появился сам и пока пуст. Потерянные заказы он не вернёт: подключать его надо было раньше.' : 'Том появился сам и пока пуст. Всё новое пойдёт в него.'
  }
}
