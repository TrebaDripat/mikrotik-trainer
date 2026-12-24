/** Два направления: сети и DevOps. У каждого свои разделы, свой путь и свой счёт пройденного. */
export type TrackId = 'net' | 'devops'

export interface TrackInfo {
  id: TrackId
  /** Как написано на переключателе. */
  name: string
  /** Хвост заголовка вкладки браузера. */
  brand: string
  /** Раздел с уроками: с него направление начинается, он же стоит в адресе урока. */
  home: 'path' | 'devops'
  /** Как этот раздел называется в тексте. */
  path: string
}

export const TRACKS = [
  { id: 'net', name: 'Сети', brand: 'Сеть на пальцах', home: 'path', path: 'Путь админа' },
  { id: 'devops', name: 'DevOps', brand: 'DevOps на пальцах', home: 'devops', path: 'Путь DevOps' },
] as const satisfies readonly TrackInfo[]

export const trackInfo = (id: TrackId): TrackInfo => TRACKS.find((track) => track.id === id)!
