/** Магазин в облаке: какая работа остаётся тебе, а какую забирает готовая служба. */
export type PartId = 'app' | 'db' | 'media' | 'queue'
export type ChoreId = 'building' | 'system' | 'program' | 'repair' | 'copies' | 'access'
/** none - такой работы здесь нет, both - облако делает, но без тебя не обойтись. */
export type Owner = 'you' | 'cloud' | 'both' | 'none'

export const PARTS: readonly { id: PartId; name: string; own: string; ready: string }[] = [
  { id: 'app', name: 'web, api', own: 'контейнеры на голой машине', ready: 'площадка для контейнеров' },
  { id: 'db', name: 'db', own: 'PostgreSQL на голой машине', ready: 'управляемая база' },
  { id: 'media', name: 'фото', own: 'папка на диске машины', ready: 'бакет' },
  { id: 'queue', name: 'письма', own: 'Redis на голой машине', ready: 'очередь облака' },
]
export const CHORES: readonly { id: ChoreId; name: string }[] = [
  { id: 'building', name: 'Здание и железо' },
  { id: 'system', name: 'Обновления Ubuntu' },
  { id: 'program', name: 'Версии программы' },
  { id: 'repair', name: 'Поднять после сбоя' },
  { id: 'copies', name: 'Копии данных' },
  { id: 'access', name: 'Кому открыт вход' },
]

/** Что меняется, когда вместо голой машины берут готовую службу. Остальное остаётся как было. */
const TAKEN: Record<PartId, Partial<Record<ChoreId, Owner>>> = {
  // Образ собираешь ты, поэтому и то, что внутри него, площадка не обновит.
  app: { system: 'cloud', repair: 'cloud' },
  db: { system: 'cloud', program: 'cloud', repair: 'cloud', copies: 'both' },
  media: { system: 'cloud', program: 'cloud', repair: 'cloud', copies: 'both' },
  queue: { system: 'cloud', program: 'cloud', repair: 'cloud' },
}

export function ownerOf(part: PartId, chore: ChoreId, ready: boolean): Owner {
  if (chore === 'building') return 'cloud'
  if (chore === 'copies' && (part === 'app' || part === 'queue')) return 'none'
  return (ready && TAKEN[part][chore]) || 'you'
}

/** Сколько клеток осталось за тобой целиком и сколько пополам с облаком. */
export function workOf(ready: readonly PartId[]): { yours: number; shared: number } {
  const owners = PARTS.flatMap((part) => CHORES.map((chore) => ownerOf(part.id, chore.id, ready.includes(part.id))))
  return { yours: owners.filter((owner) => owner === 'you').length, shared: owners.filter((owner) => owner === 'both').length }
}

const SAID: Record<PartId, { ready: string; own: string }> = {
  app: {
    ready: 'Площадка сама найдёт машину, запустит контейнер и поднимет упавший. Но образ твой: старый Python внутри него никто за тебя не обновит.',
    own: 'Контейнеры снова на голой машине. Обновлять Ubuntu и поднимать упавшее придётся тебе.',
  },
  db: {
    ready: 'Обновления PostgreSQL, замена сломавшегося сервера и ночные копии теперь у облака. А подняться из копии и проверить её всё равно надо тебе, поэтому клетка общая.',
    own: 'База на голой машине: обновить, скопировать, поднять среди ночи — всё это ты. Дешевле, пока ничего не случилось.',
  },
  media: {
    ready: 'Место в бакете не кончается, и сгоревший диск фотографиям не страшен. От удаления по ошибке спасает история версий, но включить её должен человек.',
    own: 'Фото лежат на диске одной машины. Место считать тебе, копии делать тебе, а вторая машина этих фото не увидит.',
  },
  queue: {
    ready: 'За очередью присмотрит облако. Взамен `worker` теперь говорит на его языке, и переехать в другое облако станет труднее.',
    own: 'Redis на голой машине: обновлять и поднимать его тебе. Зато он одинаковый в любом облаке.',
  },
}

export function told(ready: readonly PartId[], last: PartId | null): string {
  if (ready.length === PARTS.length) return 'Целиком твоими остались программа и доступы. Копии делает облако, но включить и проверить их должен человек. Счёт при этом вырос: в нём теперь и чужая работа.'
  if (last === null) return 'Магазин уже в облаке, но арендованы голые машины, и облако держит только здание и железо. Отдай ему, например, базу.'
  return SAID[last][ready.includes(last) ? 'ready' : 'own']
}
