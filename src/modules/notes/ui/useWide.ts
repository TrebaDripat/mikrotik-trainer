import { useSyncExternalStore } from 'react'

const QUERY = '(min-width: 820px)'

const subscribe = (notify: () => void) => {
  const media = window.matchMedia(QUERY)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}

/** Хватает ли места, чтобы карточка стояла рядом со списком, а не раскрывалась под строкой. */
export const useWide = (): boolean => useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches)
